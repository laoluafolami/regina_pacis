output "resource_group_name" {
  value       = azurerm_resource_group.main.name
  description = "Name of the resource group"
}

output "app_service_url" {
  value       = "https://${azurerm_linux_web_app.main.default_hostname}"
  description = "URL of the App Service backend"
}

output "static_web_app_url" {
  value       = azurerm_static_site.main.default_host_name
  description = "URL of the Static Web Apps frontend"
}

output "sql_server_name" {
  value       = azurerm_mssql_server.main.fully_qualified_domain_name
  description = "SQL Server fully qualified domain name"
}

output "database_name" {
  value       = azurerm_mssql_database.main.name
  description = "Name of the SQL database"
}

output "storage_account_name" {
  value       = azurerm_storage_account.main.name
  description = "Name of the storage account"
}

output "key_vault_id" {
  value       = azurerm_key_vault.main.id
  description = "ID of the Key Vault"
}
