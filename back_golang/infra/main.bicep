// Infraestructura de DiviEat: registro, entorno y base de datos.
//
// Deliberadamente NO describe las aplicaciones. Cuando una sola plantilla
// hacia las dos cosas, cada despliegue tenia que correr antes de que las
// imagenes existieran, asi que ponia un marcador de posicion en las apps y
// confiaba en una segunda pasada para corregirlo. Si esa segunda pasada
// fallaba —o si alguien corria solo la primera— el sitio quedaba sirviendo
// la imagen de ejemplo de Microsoft, con aspecto de estar funcionando.
targetScope = 'subscription'

@description('Prefijo de cada recurso. Minusculas y digitos.')
@minLength(3)
@maxLength(12)
param projectName string = 'divieat'

@allowed(['dev', 'prod'])
param environmentName string = 'dev'

@description('Container Apps no esta en todas las regiones; revisa antes de cambiar.')
param location string = 'centralus'

@description('Crea Cosmos DB sin servidor. Apagalo si vas a apuntar a un cluster propio.')
param deployDatabase bool = true

var prefix = '${projectName}-${environmentName}'
var sufijo = substring(uniqueString(subscription().subscriptionId), 0, 6)
var tags = {
  project: projectName
  environment: environmentName
  managedBy: 'bicep'
}

var registryName = toLower('${projectName}${environmentName}acr${sufijo}')

resource group 'Microsoft.Resources/resourceGroups@2024-03-01' = {
  name: 'rg-${prefix}'
  location: location
  tags: tags
}

module registry 'modules/registry.bicep' = {
  scope: group
  name: 'registry'
  params: {
    name: registryName
    location: location
    tags: tags
  }
}

module environment 'modules/environment.bicep' = {
  scope: group
  name: 'environment'
  params: {
    name: 'cae-${prefix}'
    location: location
    tags: tags
  }
}

module database 'modules/database.bicep' = if (deployDatabase) {
  scope: group
  name: 'database'
  params: {
    name: toLower('${prefix}-cosmos-${sufijo}')
    location: location
    databaseName: projectName
    tags: tags
  }
}

output resourceGroup string = group.name
output registryName string = registry.outputs.name
output registryLoginServer string = registry.outputs.loginServer
output environmentId string = environment.outputs.id

@description('Vacio cuando deployDatabase es false; entonces se pasa el propio.')
#disable-next-line outputs-should-not-contain-secrets
output mongodbUri string = deployDatabase ? database!.outputs.connectionString : ''
