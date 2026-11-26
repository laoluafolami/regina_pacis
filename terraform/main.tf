# Get current Azure context
data "azurerm_client_config" "current" {}

# Local variables for consistent naming
locals {
  environment = var.environment
  app_name    = var.app_name
  location    = var.azure_region
  
  # Common tags applied to all resources
  common_tags = {
    Environment  = local.environment
    Project      = "Regina Pacis Building Fund"
    ManagedBy    = "Terraform"
    CostCenter   = var.cost_center
    CreatedDate  = formatdate("YYYY-MM-DD", timestamp())
  }
}

# ========================================
# RESOURCE GROUP
# ========================================

resource "azurerm_resource_group" "main" {
  name       = "${local.app_name}-${local.environment}-rg"
  location   = local.location
  tags       = local.common_tags
}

# ========================================
# STORAGE ACCOUNT (for campaign images)
# ========================================

resource "azurerm_storage_account" "main" {
  name                     = "${replace(local.app_name, "-", "")}storage${local.environment}"
  resource_group_name      = azurerm_resource_group.main.name
  location                 = azurerm_resource_group.main.location
  account_tier             = "Standard"
  account_replication_type = "GRS"  # Geo-redundant
  
  https_traffic_only_enabled = true
  min_tls_version            = "TLS1_2"
  
  tags = local.common_tags
}

# Storage Container for campaign images
resource "azurerm_storage_container" "campaign_images" {
  name                  = "campaign-images"
  storage_account_name  = azurerm_storage_account.main.name
  container_access_type = "blob"
}

# CORS Configuration for Storage Account
resource "azurerm_storage_account_cors_rule" "main" {
  storage_account_id = azurerm_storage_account.main.id
  
  cors_rule {
    allowed_headers    = ["*"]
    allowed_methods    = ["GET", "HEAD", "OPTIONS"]
    allowed_origins    = ["https://${local.app_name}-frontend-${local.environment}.azurestaticapps.net"]
    exposed_headers    = ["*"]
    max_age_in_seconds = 3600
  }
}

# ========================================
# SQL DATABASE
# ========================================

# Random password for SQL admin (never use hardcoded passwords!)
resource "random_password" "sql_admin" {
  length  = 16
  special = true
}

resource "azurerm_mssql_server" "main" {
  name                         = "${local.app_name}-sql-${local.environment}"
  resource_group_name          = azurerm_resource_group.main.name
  location                     = azurerm_resource_group.main.location
  version                      = "12.0"
  administrator_login          = "azureadmin"
  administrator_login_password = random_password.sql_admin.result
  
  tags = local.common_tags
}

resource "azurerm_mssql_database" "main" {
  name           = "${local.app_name}-db"
  server_id      = azurerm_mssql_server.main.id
  collation      = "SQL_Latin1_General_CP1_CI_AS"
  license_type   = "LicenseIncluded"
  sku_name       = var.database_sku
  
  tags = local.common_tags
}

# Allow Azure services to access database
resource "azurerm_mssql_firewall_rule" "azure_services" {
  name             = "AllowAzureServices"
  server_id        = azurerm_mssql_server.main.id
  start_ip_address = "0.0.0.0"
  end_ip_address   = "0.0.0.0"
}

# ========================================
# KEY VAULT (for secrets)
# ========================================

resource "azurerm_key_vault" "main" {
  name                = "${replace(local.app_name, "-", "")}kv${local.environment}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  tenant_id           = data.azurerm_client_config.current.tenant_id
  sku_name            = "standard"
  
  enabled_for_disk_encryption  = true
  enabled_for_template_deployment = true
  enable_rbac_authorization    = true
  purge_protection_enabled     = true
  soft_delete_retention_days   = 90
  
  tags = local.common_tags
}

# Store SQL Server admin password in Key Vault
resource "azurerm_key_vault_secret" "sql_admin_password" {
  name         = "sql-admin-password"
  value        = random_password.sql_admin.result
  key_vault_id = azurerm_key_vault.main.id
}

# Store database connection string in Key Vault
resource "azurerm_key_vault_secret" "database_connection_string" {
  name         = "database-connection-string"
  value        = "Server=tcp:${azurerm_mssql_server.main.fully_qualified_domain_name},1433;Initial Catalog=${azurerm_mssql_database.main.name};Persist Security Info=False;User ID=azureadmin;Password=${random_password.sql_admin.result};MultipleActiveResultSets=False;Encrypt=True;TrustServerCertificate=False;Connection Timeout=30;"
  key_vault_id = azurerm_key_vault.main.id
}

# ========================================
# APP SERVICE (backend API)
# ========================================

resource "azurerm_service_plan" "main" {
  name                = "${local.app_name}-plan-${local.environment}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  os_type             = "Linux"
  sku_name            = var.app_service_tier
  
  tags = local.common_tags
}

resource "azurerm_linux_web_app" "main" {
  name                = "${local.app_name}-api-${local.environment}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  service_plan_id     = azurerm_service_plan.main.id
  
  site_config {
    application_stack {
      node_version = "20-lts"
    }
    
    minimum_tls_version             = "1.2"
    always_on                       = true
    http2_enabled                   = true
    
    health_check_path = "/health"
  }
  
  identity {
    type = "SystemAssigned"
  }
  
  app_settings = {
    PORT                      = "3001"
    NODE_ENV                  = var.environment
    WEBSITE_RUN_FROM_PACKAGE  = "1"
    PAYSTACK_SECRET_KEY       = "TEMP"  # Will be set from Key Vault in production
    PAYSTACK_PUBLIC_KEY       = "TEMP"  # Will be set from Key Vault in production
  }
  
  tags = local.common_tags
}

# ========================================
# STATIC WEB APP (frontend)
# ========================================

resource "azurerm_static_site" "main" {
  name                = "${local.app_name}-frontend-${local.environment}"
  location            = "westus2"  # Static Web Apps location (limited regions)
  resource_group_name = azurerm_resource_group.main.name
  sku_tier            = "Free"
  sku_size            = "Free"
  
  tags = local.common_tags
}
