variable "environment" {
  description = "Environment name (dev, staging, prod)"
  type        = string
  default     = "prod"
  
  validation {
    condition     = contains(["dev", "staging", "prod"], var.environment)
    error_message = "Environment must be dev, staging, or prod"
  }
}

variable "azure_region" {
  description = "Azure region for resources"
  type        = string
  default     = "Central US"
}

variable "app_name" {
  description = "Application name prefix"
  type        = string
  default     = "rpbf"
}

variable "cost_center" {
  description = "Cost center code for billing"
  type        = string
  default     = "CC-001"
}

# Database Configuration
variable "database_tier" {
  description = "Azure SQL Database tier"
  type        = string
  default     = "Standard"
}

variable "database_sku" {
  description = "Database SKU"
  type        = string
  default     = "S0"  # S0 = Standard, 10 GB
}

variable "backup_retention_days" {
  description = "Database backup retention in days"
  type        = number
  default     = 35
}

# App Service Configuration
variable "app_service_tier" {
  description = "App Service tier (B1, B2, S1, etc.)"
  type        = string
  default     = "B2"
}

variable "min_instances" {
  description = "Minimum App Service instances"
  type        = number
  default     = 2
}

variable "max_instances" {
  description = "Maximum App Service instances"
  type        = number
  default     = 5
}

# Network Configuration
variable "vnet_address_space" {
  description = "Virtual Network address space"
  type        = list(string)
  default     = ["10.0.0.0/16"]
}
