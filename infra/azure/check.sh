#!/bin/sh
# Read only: what this subscription allows. Prints no IDs. Run in Azure Cloud Shell or after `az login`.
#   sh infra/azure/check.sh my-dns-label
label=${1:?give the DNS label you want}
base=https://management.azure.com/subscriptions/$(az account show --query id -o tsv)

az account show --query "{subscription:name, state:state}" -o table
az rest --method get --url "$base?api-version=2022-12-01" \
  --query "{offer:subscriptionPolicies.quotaId, spendingLimit:subscriptionPolicies.spendingLimit}" -o table
echo "--- regions a policy allows (nothing listed means no restriction)"
az policy assignment list --query "[].parameters.listOfAllowedLocations.value" -o tsv

regions=$(az policy assignment list --query "[].parameters.listOfAllowedLocations.value[]" -o tsv | tr -d '\r' | tr '\t' ' ')
for region in ${regions:-belgiumcentral uksouth westus2}; do
  echo "=== $region"
  echo "sizes ('Location' in the second column: not usable here. 'Zone' alone: usable without picking a zone)"
  az vm list-skus -l "$region" --all --resource-type virtualMachines -o tsv \
    --query "[?name=='Standard_B2ats_v2' || name=='Standard_B2pts_v2' || name=='Standard_B1s'].[name, join('+', restrictions[].type)]"
  echo "quotas: name, used, limit"
  az vm list-usage -l "$region" -o tsv --query "[?name.value=='cores' || contains(name.value, 'asv2')].[name.value, currentValue, limit]"
  az network list-usages -l "$region" -o tsv --query "[?contains(name.value, 'PublicIPAddresses')].[name.value, currentValue, limit]"
  echo "name $label available: $(az rest --method get -o tsv --query available \
    --url "$base/providers/Microsoft.Network/locations/$region/CheckDnsNameAvailability?domainNameLabel=$label&api-version=2024-05-01")"
done

for namespace in Microsoft.Compute Microsoft.Network; do
  echo "$namespace: $(az provider show -n "$namespace" --query registrationState -o tsv)"
done
