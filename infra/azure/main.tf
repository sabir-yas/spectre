# One Ubuntu VM with a fixed IP and an Azure hostname, for an Azure for Students subscription.
# Costs, checks and teardown: docs/deployment-azure.md. Review `terraform plan` before every apply.
terraform {
  required_version = ">= 1.6"
  required_providers {
    azurerm = { source = "hashicorp/azurerm", version = "~> 4.0" }
  }
}

# The subscription comes from ARM_SUBSCRIPTION_ID, so no ID is ever written to a file.
provider "azurerm" {
  features {}
  resource_provider_registrations = "none" # registering is a subscription change: do it yourself
}

# A student subscription allows only a few regions; infra/azure/check.sh shows which and what they offer.
variable "region" {
  type    = string
  default = "belgiumcentral"
}

variable "dns_label" {
  type        = string
  description = "The site becomes <label>.<region>.cloudapp.azure.com"
}

variable "ssh_public_key" {
  type        = string
  description = "Contents of your .pub file"
}

variable "ssh_cidr" {
  type        = string
  description = "Who may reach SSH, e.g. 203.0.113.7/32"
  validation {
    condition     = can(cidrnetmask(var.ssh_cidr)) && try(tonumber(split("/", var.ssh_cidr)[1]), 0) >= 24
    error_message = "Give your own IPv4 address range, /24 or narrower."
  }
}

variable "size" {
  type    = string
  default = "Standard_B2ats_v2" # x86-64, 2 vCPU, 1 GiB; 750 free hours a month for students
}

# The default is the cheap paid disk (about $2.40 a month). If your portal lists the 64 GB P6 SSD as a free
# service, set "Premium_LRS" and 64 instead. A 64 GB premium disk that is not free costs about $10 a month.
variable "os_disk_type" {
  type    = string
  default = "StandardSSD_LRS"
}

variable "os_disk_gb" {
  type    = number
  default = 32
}

# Microsoft lists Azure for Students as not supported by Cost Management, so this is off unless you set it.
variable "budget_email" {
  type    = string
  default = ""
}

variable "budget_start" {
  type    = string
  default = "2027-01-01T00:00:00Z" # the first day of the month you apply in
}

locals {
  tags = { project = "spectre", cost = "student-credit" }
}

resource "azurerm_resource_group" "spectre" {
  name     = "spectre"
  location = var.region
  tags     = local.tags
}

resource "azurerm_virtual_network" "spectre" {
  name                = "spectre"
  resource_group_name = azurerm_resource_group.spectre.name
  location            = var.region
  address_space       = ["10.20.0.0/24"]
  tags                = local.tags
}

resource "azurerm_subnet" "spectre" {
  name                 = "spectre"
  resource_group_name  = azurerm_resource_group.spectre.name
  virtual_network_name = azurerm_virtual_network.spectre.name
  address_prefixes     = ["10.20.0.0/26"]
}

# Azure's own last rule refuses everything else from the internet.
resource "azurerm_network_security_group" "spectre" {
  name                = "spectre"
  resource_group_name = azurerm_resource_group.spectre.name
  location            = var.region
  tags                = local.tags

  dynamic "security_rule" {
    for_each = [
      { name = "ssh", priority = 100, protocol = "Tcp", port = "22", source = var.ssh_cidr },
      { name = "http", priority = 110, protocol = "Tcp", port = "80", source = "Internet" },
      { name = "https", priority = 120, protocol = "Tcp", port = "443", source = "Internet" },
      { name = "http3", priority = 130, protocol = "Udp", port = "443", source = "Internet" },
    ]
    content {
      name                       = security_rule.value.name
      priority                   = security_rule.value.priority
      direction                  = "Inbound"
      access                     = "Allow"
      protocol                   = security_rule.value.protocol
      source_address_prefix      = security_rule.value.source
      source_port_range          = "*"
      destination_address_prefix = "*"
      destination_port_range     = security_rule.value.port
    }
  }
}

resource "azurerm_subnet_network_security_group_association" "spectre" {
  subnet_id                 = azurerm_subnet.spectre.id
  network_security_group_id = azurerm_network_security_group.spectre.id
}

# Static, so the hostname survives a restart. About $3.65 a month: there is no free amount we could confirm.
resource "azurerm_public_ip" "spectre" {
  name                = "spectre"
  resource_group_name = azurerm_resource_group.spectre.name
  location            = var.region
  allocation_method   = "Static"
  sku                 = "Standard"
  domain_name_label   = var.dns_label
  tags                = local.tags
}

resource "azurerm_network_interface" "spectre" {
  name                = "spectre"
  resource_group_name = azurerm_resource_group.spectre.name
  location            = var.region
  tags                = local.tags

  ip_configuration {
    name                          = "public"
    subnet_id                     = azurerm_subnet.spectre.id
    private_ip_address_allocation = "Dynamic"
    public_ip_address_id          = azurerm_public_ip.spectre.id
  }
}

resource "azurerm_linux_virtual_machine" "spectre" {
  name                            = "spectre"
  resource_group_name             = azurerm_resource_group.spectre.name
  location                        = var.region
  size                            = var.size
  network_interface_ids           = [azurerm_network_interface.spectre.id]
  admin_username                  = "spectre"
  disable_password_authentication = true
  secure_boot_enabled             = true
  vtpm_enabled                    = true
  tags                            = local.tags
  # Line endings are normalised: a Windows checkout would otherwise break the script on the server.
  custom_data = base64encode(replace(file("${path.module}/setup.sh"), "\r\n", "\n"))

  admin_ssh_key {
    username   = "spectre"
    public_key = var.ssh_public_key
  }

  os_disk {
    caching              = "ReadWrite"
    storage_account_type = var.os_disk_type
    disk_size_gb         = var.os_disk_gb
  }

  source_image_reference {
    publisher = "Canonical"
    offer     = "ubuntu-24_04-lts"
    sku       = "server"
    version   = "latest"
  }

  # The firewall must be in place before the server is reachable.
  depends_on = [azurerm_subnet_network_security_group_association.spectre]
}

data "azurerm_subscription" "current" {}

# Email only, on credit used in a year. It stops nothing: the spending limit is what does.
resource "azurerm_consumption_budget_subscription" "spectre" {
  count           = var.budget_email == "" ? 0 : 1
  name            = "spectre-credit"
  subscription_id = data.azurerm_subscription.current.id
  amount          = 100
  time_grain      = "Annually"

  time_period {
    start_date = var.budget_start
  }

  # Percentages of 100, so also dollars. Five is the most Azure allows.
  dynamic "notification" {
    for_each = [5, 10, 25, 50, 75]
    content {
      operator       = "GreaterThan"
      threshold      = notification.value
      contact_emails = [var.budget_email]
    }
  }
}

output "host" {
  value = azurerm_public_ip.spectre.fqdn
}

output "ip" {
  value = azurerm_public_ip.spectre.ip_address
}
