# One Lightsail server, its fixed IP, its firewall and a budget alarm. Nothing else.
# Review `terraform plan` before every apply; `terraform destroy` removes all of it.
terraform {
  required_version = ">= 1.6"
  required_providers {
    aws = { source = "hashicorp/aws", version = "~> 6.0" }
  }
}

variable "region" {
  type    = string
  default = "us-east-1"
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

variable "alert_email" {
  type = string
}

provider "aws" {
  region = var.region
  default_tags { tags = { project = "spectre" } }
}

resource "aws_lightsail_key_pair" "spectre" {
  name       = "spectre-key"
  public_key = var.ssh_public_key
}

resource "aws_lightsail_instance" "spectre" {
  name              = "spectre"
  availability_zone = "${var.region}a"
  blueprint_id      = "ubuntu_24_04"
  bundle_id         = "micro_3_0" # $7 a month: 1 GB RAM, 2 vCPU, 40 GB, 2 TB transfer
  ip_address_type   = "ipv4"      # no IPv6, so the firewall rules below are the whole firewall
  key_pair_name     = aws_lightsail_key_pair.spectre.name
  # Docker, and 1 GB of swap so a short spike slows the server down instead of killing a container.
  user_data = <<-SCRIPT
    set -eu
    fallocate -l 1G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
    echo '/swapfile none swap sw 0 0' >> /etc/fstab
    # Wait for the first-boot updates to release the lock instead of failing.
    apt-get -o DPkg::Lock::Timeout=600 update
    DEBIAN_FRONTEND=noninteractive apt-get -o DPkg::Lock::Timeout=600 install -y docker.io docker-compose-v2
    usermod -aG docker ubuntu
  SCRIPT
}

resource "aws_lightsail_static_ip" "spectre" {
  name = "spectre-ip"
}

resource "aws_lightsail_static_ip_attachment" "spectre" {
  static_ip_name = aws_lightsail_static_ip.spectre.name
  instance_name  = aws_lightsail_instance.spectre.name
}

resource "aws_lightsail_instance_public_ports" "spectre" {
  instance_name = aws_lightsail_instance.spectre.name
  port_info {
    protocol  = "tcp"
    from_port = 22
    to_port   = 22
    cidrs     = [var.ssh_cidr]
  }
  port_info {
    protocol  = "tcp"
    from_port = 80
    to_port   = 80
  }
  port_info {
    protocol  = "tcp"
    from_port = 443
    to_port   = 443
  }
  port_info {
    protocol  = "udp"
    from_port = 443
    to_port   = 443
  }
}

# An alarm, not a limit: it emails you and stops nothing. Covers the whole account.
resource "aws_budgets_budget" "spectre" {
  name         = "spectre-monthly"
  budget_type  = "COST"
  limit_amount = "10"
  limit_unit   = "USD"
  time_unit    = "MONTHLY"

  # Count usage even while credits are paying for it, or the alarm stays silent until they run out.
  cost_types {
    include_credit = false
    include_refund = false
  }

  dynamic "notification" {
    for_each = [5, 8, 10]
    content {
      comparison_operator        = "GREATER_THAN"
      threshold                  = notification.value
      threshold_type             = "ABSOLUTE_VALUE"
      notification_type          = "ACTUAL"
      subscriber_email_addresses = [var.alert_email]
    }
  }
}

output "ip" {
  value = aws_lightsail_static_ip.spectre.ip_address
}
