terraform {
  required_version = ">= 1.0"
  
  required_providers {
    azurerm = {
      source  = "hashicorp/azurerm"
      version = "~> 3.0"
    }
  }
  
  # Store state in Azure Storage Account (not local computer)
  backend "azurerm" {
    resource_group_name  = "rpbf-learn-rg"
    storage_account_name = "rpbfterraform123"  # Change to your storage account name
    container_name       = "tfstate"
    key                  = "prod.tfstate"
  }
}

provider "azurerm" {
  features {}
}
