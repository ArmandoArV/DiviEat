@description('A container app that pulls from ACR with a managed identity.')
param name string
param location string
param tags object = {}

param environmentId string
param registryName string
param image string

param cpu string = '0.5'
param memory string = '1Gi'

@description('One keeps the app warm. Zero costs nothing while idle but makes the first request after a quiet spell pay a cold start.')
@minValue(0)
param minReplicas int = 1

@minValue(1)
param maxReplicas int = 2

param targetPort int

@description('False keeps the app reachable only from inside the environment. The ticket reader has no business being on the public internet.')
param external bool = true

param env array = []

@description('Secret values, as {name, value}. Referenced from `env` with secretRef.')
@secure()
param secrets object = {}

@description('Path probed for readiness. Empty disables the probe.')
param healthPath string = '/health'

resource registry 'Microsoft.ContainerRegistry/registries@2023-07-01' existing = {
  name: registryName
}

// User-assigned so the pull permission outlives the app being recreated.
resource identity 'Microsoft.ManagedIdentity/userAssignedIdentities@2023-01-31' = {
  name: '${name}-id'
  location: location
  tags: tags
}

var acrPullRoleId = '7f951dda-4ed3-4680-a7ca-43fe172d538d'

resource pullPermission 'Microsoft.Authorization/roleAssignments@2022-04-01' = {
  scope: registry
  name: guid(registry.id, identity.id, acrPullRoleId)
  properties: {
    principalId: identity.properties.principalId
    roleDefinitionId: subscriptionResourceId('Microsoft.Authorization/roleDefinitions', acrPullRoleId)
    principalType: 'ServicePrincipal'
  }
}

var listaDeSecretos = [for clave in items(secrets): {
  name: clave.key
  value: clave.value
}]

resource app 'Microsoft.App/containerApps@2024-03-01' = {
  name: name
  location: location
  tags: tags
  identity: {
    type: 'UserAssigned'
    userAssignedIdentities: {
      '${identity.id}': {}
    }
  }
  properties: {
    environmentId: environmentId
    configuration: {
      ingress: {
        external: external
        targetPort: targetPort
        transport: 'auto'
        allowInsecure: false
      }
      registries: [
        {
          server: registry.properties.loginServer
          identity: identity.id
        }
      ]
      secrets: listaDeSecretos
    }
    template: {
      containers: [
        {
          name: 'app'
          image: image
          resources: {
            cpu: json(cpu)
            memory: memory
          }
          env: env
          probes: empty(healthPath) ? [] : [
            {
              type: 'Readiness'
              httpGet: {
                path: healthPath
                port: targetPort
              }
              // The reader loads a recognition model before it can answer, so
              // probing it on the same schedule as a plain API would kill it
              // during startup.
              initialDelaySeconds: 10
              periodSeconds: 15
              failureThreshold: 10
            }
          ]
        }
      ]
      scale: {
        minReplicas: minReplicas
        maxReplicas: maxReplicas
      }
    }
  }
  dependsOn: [
    pullPermission
  ]
}

output fqdn string = app.properties.configuration.ingress.fqdn
output name string = app.name
