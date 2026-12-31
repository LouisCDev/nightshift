# Nightshift

Scales non-production ECS services to zero at 19:00 on weekdays and restores them at 07:00, so idle environments stop costing money. Opt a service in with the tag `nightshift=true`.

```mermaid
flowchart LR
  S[EventBridge Scheduler] -- park / wake --> L[Lambda] --> ECS[Tagged ECS services]
  L -- saves the size as a tag --> ECS
```

## Behaviour

- The previous size is written to the tag `nightshift-desired` before scaling down.
- Running twice changes nothing, and a service scaled up by hand while parked is left alone.
- IAM allows changes only to services that carry the tag.

## Deploy

```sh
node --test
terraform -chdir=terraform init && terraform -chdir=terraform apply
```

## Try it

The deployment includes a demonstration service that has no servers, so it never runs a container.

```sh
aws lambda invoke --function-name nightshift --cli-binary-format raw-in-base64-out --payload '{"action":"park"}' out.json && cat out.json
aws lambda invoke --function-name nightshift --cli-binary-format raw-in-base64-out --payload '{"action":"wake"}' out.json && cat out.json
```

## Cost

Two short Lambda runs a day are within the free allowances.

## Limits

ECS services only, in one region, on a fixed weekday schedule. Services with their own auto scaling minimum above zero would be scaled back up by it.
