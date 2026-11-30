#!/usr/bin/env bash
# Configuracion de una sola vez para que GitHub pueda desplegar en Azure.
#
# Crea una identidad federada (OIDC) en vez de un secreto de larga vida:
# GitHub prueba quien es en cada corrida y no hay credencial que rotar ni que
# se pueda filtrar en un log.
#
#   ./back_golang/infra/configurar-github.sh
#
# Necesita `az` y `gh` con sesion iniciada.
set -euo pipefail

SUSCRIPCION="${SUSCRIPCION:-1ff8632a-5ad7-4d2d-95e0-09ef26a34aee}"
REPO="${REPO:-$(gh repo view --json nameWithOwner -q .nameWithOwner)}"
APP="${APP:-divieat-github-deploy}"
ENTORNO="${ENTORNO:-azure-dev}"

echo "==> suscripcion: $SUSCRIPCION"
echo "==> repositorio: $REPO"
az account set --subscription "$SUSCRIPCION"
TENANT=$(az account show --query tenantId -o tsv)

# --- identidad ------------------------------------------------------------
ID_APP=$(az ad app list --display-name "$APP" --query "[0].appId" -o tsv)
if [ -z "$ID_APP" ]; then
  echo "==> creando el registro de aplicacion"
  ID_APP=$(az ad app create --display-name "$APP" --query appId -o tsv)
  az ad sp create --id "$ID_APP" > /dev/null
else
  echo "==> ya existia: $ID_APP"
fi

# --- federacion -----------------------------------------------------------
# Un credencial por disparador. El del environment cubre los despliegues; el
# de release cubre la publicacion de una version.
for sujeto in \
  "repo:${REPO}:environment:${ENTORNO}" \
  "repo:${REPO}:ref:refs/heads/main"
do
  nombre="fed-$(echo "$sujeto" | tr ':/' '--')"
  if ! az ad app federated-credential list --id "$ID_APP" \
        --query "[?subject=='${sujeto}']" -o tsv | grep -q .; then
    echo "==> federando $sujeto"
    az ad app federated-credential create --id "$ID_APP" --parameters "{
      \"name\": \"${nombre:0:120}\",
      \"issuer\": \"https://token.actions.githubusercontent.com\",
      \"subject\": \"${sujeto}\",
      \"audiences\": [\"api://AzureADTokenExchange\"]
    }" > /dev/null
  fi
done

# --- permisos -------------------------------------------------------------
# Contributor sobre la suscripcion, no sobre un grupo: la plantilla crea el
# grupo de recursos, y para eso hace falta alcance de suscripcion. Si prefieres
# acotarlo, crea el grupo a mano y cambia la plantilla a `targetScope =
# 'resourceGroup'`.
PRINCIPAL=$(az ad sp show --id "$ID_APP" --query id -o tsv)
if ! az role assignment list --assignee "$PRINCIPAL" \
      --scope "/subscriptions/$SUSCRIPCION" --role Contributor -o tsv | grep -q .; then
  echo "==> asignando Contributor"
  az role assignment create --assignee-object-id "$PRINCIPAL" \
    --assignee-principal-type ServicePrincipal \
    --role Contributor --scope "/subscriptions/$SUSCRIPCION" > /dev/null
fi

# --- GitHub ---------------------------------------------------------------
echo "==> guardando variables en $REPO"
gh variable set AZURE_CLIENT_ID       --body "$ID_APP"     --repo "$REPO"
gh variable set AZURE_TENANT_ID       --body "$TENANT"     --repo "$REPO"
gh variable set AZURE_SUBSCRIPTION_ID --body "$SUSCRIPCION" --repo "$REPO"

echo
echo "Listo. Falta cargar los secretos, que no se guardan aqui a proposito:"
echo
echo "  gh secret set PEY_API_KEY        --repo $REPO"
echo "  gh secret set PEY_WEBHOOK_SECRET --repo $REPO"
echo "  gh secret set MONGODB_URI        --repo $REPO"
echo
echo "Y crea el environment «$ENTORNO» en Settings > Environments, que es lo"
echo "que permite exigir una aprobacion antes de cada despliegue."
