// Las tres aplicaciones de DiviEat.
//
// Separada de la infraestructura a proposito: esta plantilla EXIGE las
// imagenes, asi que no se puede desplegar antes de que existan y por tanto no
// puede dejar una app sirviendo un marcador de posicion.
targetScope = 'resourceGroup'

param projectName string = 'divieat'

@allowed(['dev', 'prod'])
param environmentName string = 'dev'

param location string = resourceGroup().location
param environmentId string
param registryName string

@description('Imagenes con su etiqueta. Obligatorias: el pipeline pasa el commit que acaba de construir.')
@minLength(1)
param apiImage string
@minLength(1)
param webImage string
@minLength(1)
param ocrImage string

@description('Uno mantiene todo caliente. Cero deja de cobrar mientras nadie prueba, a cambio de un arranque en frio.')
@minValue(0)
param minReplicas int = 1

@description('El lector carga PyTorch y un modelo; por debajo de esto lo matan antes de que conteste.')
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
param testMode bool = true
param testMaxAmountMxn string = '1'

var prefix = '${projectName}-${environmentName}'
var tags = {
  project: projectName
  environment: environmentName
  managedBy: 'bicep'
}

// --- ticket reader -------------------------------------------------------
// Internal only. It holds no secrets and makes no charges, but it is also the
// slowest and heaviest thing here, and nothing outside needs to reach it.
module ocr 'modules/containerapp.bicep' = {
  name: 'ocr'
  params: {
    name: 'ca-${prefix}-ocr'
    location: location
    tags: tags
    environmentId: environmentId
    registryName: registryName
    image: ocrImage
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
  name: 'api'
  params: {
    name: 'ca-${prefix}-api'
    location: location
    tags: tags
    environmentId: environmentId
    registryName: registryName
    image: apiImage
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
  name: 'web'
  params: {
    name: 'ca-${prefix}-web'
    location: location
    tags: tags
    environmentId: environmentId
    registryName: registryName
    image: webImage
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

@description('Abre esto en el telefono.')
output webUrl string = 'https://${web.outputs.fqdn}'

output apiUrl string = 'https://${api.outputs.fqdn}'

@description('Registra esta URL en el portal de Pey, en el engrane junto a la API key.')
output webhookUrl string = 'https://${api.outputs.fqdn}/webhooks/pey/codi'
