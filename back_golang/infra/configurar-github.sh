#!/usr/bin/env bash
# Configuracion de una sola vez para que GitHub pueda desplegar en Azure.
#
# Crea una identidad federada (OIDC) en vez de un secreto de larga vida:
# GitHub prueba quien es en cada corrida y no hay credencial que rotar ni que
# se pueda filtrar en un log.
#
# Todo queda en el *environment* de GitHub, no en el repositorio. Asi el
# despliegue puede exigir una aprobacion antes de usar esos valores, y manana
# un entorno de produccion puede tener los suyos sin tocar estos.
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
echo "==> environment: $ENTORNO"
az account set --subscription "$SUSCRIPCION"
TENANT=$(az account show --query tenantId -o tsv)

# --- environment ----------------------------------------------------------
# Tiene que existir antes de poder colgarle nada.
echo "==> asegurando el environment"
gh api -X PUT "repos/${REPO}/environments/${ENTORNO}" --silent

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
# El sujeto tiene que coincidir, caracter por caracter, con el que GitHub
# presenta. Con `environment: azure-dev` en el job emite el del environment y
# no el de la rama.
#
# Y lo puede emitir de dos formas: con los nombres, o con los identificadores
# inmutables (`usuario@123/repo@456`), que sobreviven a renombrar el repo.
# Cual de las dos use no es evidente desde aqui, y si no empata el error dice
# «No matching federated identity record» sin aclarar cual esperaba. Se
# registran ambas: sobra una y cuesta nada.
OWNER="${REPO%%/*}"
NOMBRE_REPO="${REPO##*/}"
ID_OWNER=$(gh api "users/${OWNER}" --jq .id 2>/dev/null || echo "")
ID_REPO=$(gh api "repos/${REPO}" --jq .id 2>/dev/null || echo "")

SUJETOS=("repo:${REPO}:environment:${ENTORNO}")
if [ -n "$ID_OWNER" ] && [ -n "$ID_REPO" ]; then
  SUJETOS+=("repo:${OWNER}@${ID_OWNER}/${NOMBRE_REPO}@${ID_REPO}:environment:${ENTORNO}")
fi

indice=0
for sujeto in "${SUJETOS[@]}"; do
  indice=$((indice + 1))
  if az ad app federated-credential list --id "$ID_APP" \
       --query "[?subject=='${sujeto}']" -o tsv | grep -q .; then
    continue
  fi
  echo "==> federando $sujeto"
  az ad app federated-credential create --id "$ID_APP" --parameters "{
    \"name\": \"gh-${ENTORNO}-${indice}\",
    \"issuer\": \"https://token.actions.githubusercontent.com\",
    \"subject\": \"${sujeto}\",
    \"audiences\": [\"api://AzureADTokenExchange\"]
  }" > /dev/null
done

# --- permisos -------------------------------------------------------------
# Contributor sobre la suscripcion, no sobre un grupo: la plantilla crea el
# grupo de recursos, y para eso hace falta alcance de suscripcion. Si prefieres
# acotarlo, crea el grupo a mano y cambia la plantilla a
# `targetScope = 'resourceGroup'`.
PRINCIPAL=$(az ad sp show --id "$ID_APP" --query id -o tsv)
if ! az role assignment list --assignee "$PRINCIPAL" \
      --scope "/subscriptions/$SUSCRIPCION" --role Contributor -o tsv | grep -q .; then
  echo "==> asignando Contributor"
  az role assignment create --assignee-object-id "$PRINCIPAL" \
    --assignee-principal-type ServicePrincipal \
    --role Contributor --scope "/subscriptions/$SUSCRIPCION" > /dev/null
fi

# --- variables del environment --------------------------------------------
echo "==> variables"
gh variable set AZURE_CLIENT_ID       --env "$ENTORNO" --repo "$REPO" --body "$ID_APP"
gh variable set AZURE_TENANT_ID       --env "$ENTORNO" --repo "$REPO" --body "$TENANT"
gh variable set AZURE_SUBSCRIPTION_ID --env "$ENTORNO" --repo "$REPO" --body "$SUSCRIPCION"

# --- secretos del environment ---------------------------------------------
# Se leen del entorno si ya estan, y si no se piden sin eco. No se pasan por
# argumento a proposito: un argumento queda en el historial del shell y en la
# lista de procesos.
pedir_secreto() {
  local nombre="$1" descripcion="$2" valor="${!1-}"
  if [ -z "$valor" ]; then
    printf '    %s (%s), enter para omitir: ' "$nombre" "$descripcion" >&2
    read -rs valor
    printf '\n' >&2
  fi
  if [ -z "$valor" ]; then
    echo "    omitido: $nombre" >&2
    return
  fi
  printf '%s' "$valor" | gh secret set "$nombre" --env "$ENTORNO" --repo "$REPO"
  echo "    guardado: $nombre" >&2
}

echo "==> secretos"
pedir_secreto PEY_API_KEY        "portal.mipey.mx/developers"
pedir_secreto PEY_WEBHOOK_SECRET "se genera al crear el webhook"
pedir_secreto MONGODB_URI        "Atlas o Cosmos"

echo
echo "Listo. Revisa el environment en:"
echo "  https://github.com/${REPO}/settings/environments"
echo
echo "Ahi puedes exigir una aprobacion antes de cada despliegue, que es la"
echo "razon de que todo esto cuelgue del environment y no del repositorio."
