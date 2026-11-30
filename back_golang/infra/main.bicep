// DiviEat on Azure Container Apps: web, API and ticket reader.
//
// Sized to be testable rather than to be cheap. Everything keeps one replica
// warm, because a cold start on a multi-gigabyte recognition image is the
// difference between a demo that works and one that looks broken. Turn
// minReplicas down to zero when nobody is testing.
targetScope = 'subscription'

@description('Short name that prefixes every resource. Lowercase letters and digits.')
@minLength(3)
@maxLength(12)
param projectName string = 'divieat'

@allowed(['dev', 'prod'])
param environmentName string = 'dev'

@description('Container Apps is not in every region; check before changing.')
param location string = 'centralus'

@description('Image tags. The pipeline passes the commit it just built.')
param apiImage string = ''
param webImage string = ''
param ocrImage string = ''

@description('One keeps every app warm. Zero is cheaper and makes the first request pay a cold start.')
@minValue(0)
param minReplicas int = 1

@description('The reader loads PyTorch and a recognition model; below this it is killed before it can answer.')
param ocrCpu string = '2.0'
param ocrMemory string = '4Gi'

@secure()
param mongodbUri string = ''
@secure()
param peyApiKey string
@secure()
param peyWebhookSecret string

param peyBankAccountId string = ''
param qrExpirationSeconds int = 900

@description('Pey has no sandbox, so charges are real money. Leave this on until the demo means to take an actual payment.')
param testMode bool = true
param testMaxAmountMxn string = '1'

var prefix = '${projectName}-${environmentName}'
var sufijo = substring(uniqueString(subscription().subscriptionId), 0, 6)
var tags = {
  project: projectName
  environment: environmentName
  managedBy: 'bicep'
}

// Registry names take neither hyphens nor uppercase and must be unique across
// all of Azure.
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

// Placeholder while the registry is still empty: the first deploy creates the
// infrastructure, the pipeline then builds and deploys again with real tags.
var marcador = 'mcr.microsoft.com/k8se/quickstart:latest'

// --- ticket reader -------------------------------------------------------
// Internal only. It holds no secrets and makes no charges, but it is also the
// slowest and heaviest thing here, and nothing outside needs to reach it.
module ocr 'modules/containerapp.bicep' = {
  scope: group
  name: 'ocr'
  params: {
    name: 'ca-${prefix}-ocr'
    location: location
    tags: tags
    environmentId: environment.outputs.id
    registryName: registry.outputs.name
    image: empty(ocrImage) ? marcador : ocrImage
    cpu: ocrCpu
    memory: ocrMemory
    minReplicas: minReplicas
    maxReplicas: 2
    targetPort: 8000
    external: false
    healthPath: '/salud'
    env: [
      { name: 'PORT', value: '8000' }
      { name: 'DATABASE_NAME', value: projectName }
    ]
  }
}

var ocrUrl = 'https://${ocr.outputs.fqdn}'

// --- API -----------------------------------------------------------------
module api 'modules/containerapp.bicep' = {
  scope: group
  name: 'api'
  params: {
    name: 'ca-${prefix}-api'
    location: location
    tags: tags
    environmentId: environment.outputs.id
    registryName: registry.outputs.name
    image: empty(apiImage) ? marcador : apiImage
    minReplicas: minReplicas
    targetPort: 8080
    // Public because Pey posts its webhook here from outside.
    external: true
    healthPath: '/health'
    secrets: {
      'pey-api-key': peyApiKey
      'pey-webhook-secret': peyWebhookSecret
      'mongodb-uri': mongodbUri
    }
    env: [
      { name: 'PORT', value: '8080' }
      { name: 'DATABASE_NAME', value: projectName }
      { name: 'PEY_QR_EXPIRATION_SECONDS', value: string(qrExpirationSeconds) }
      { name: 'PEY_TEST_MODE', value: testMode ? 'true' : 'false' }
      { name: 'PEY_TEST_MAX_AMOUNT_MXN', value: testMaxAmountMxn }
      { name: 'PEY_BANK_ACCOUNT_ID', value: peyBankAccountId }
      { name: 'OCR_SERVICE_URL', value: ocrUrl }
      { name: 'OCR_TIMEOUT_SECONDS', value: '120' }
      { name: 'PEY_API_KEY', secretRef: 'pey-api-key' }
      { name: 'PEY_WEBHOOK_SECRET', secretRef: 'pey-webhook-secret' }
      { name: 'MONGODB_URI', secretRef: 'mongodb-uri' }
    ]
  }
}

// --- web -----------------------------------------------------------------
// Reaches the API over the internal network. The browser only ever sees this
// origin: the app proxies /api itself, so there is no CORS and the phone has
// a single address to reach.
module web 'modules/containerapp.bicep' = {
  scope: group
  name: 'web'
  params: {
    name: 'ca-${prefix}-web'
    location: location
    tags: tags
    environmentId: environment.outputs.id
    registryName: registry.outputs.name
    image: empty(webImage) ? marcador : webImage
    minReplicas: minReplicas
    targetPort: 3000
    external: true
    healthPath: ''
    env: [
      { name: 'PORT', value: '3000' }
      { name: 'API_URL', value: 'https://${api.outputs.fqdn}' }
    ]
  }
}

output resourceGroup string = group.name
output registryLoginServer string = registry.outputs.loginServer
output registryName string = registry.outputs.name

@description('Open this on the phone.')
output webUrl string = 'https://${web.outputs.fqdn}'

output apiUrl string = 'https://${api.outputs.fqdn}'

@description('Register this in the Pey portal, under the gear next to the API key.')
output webhookUrl string = 'https://${api.outputs.fqdn}/webhooks/pey/codi'
