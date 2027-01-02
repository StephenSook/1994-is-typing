#!/usr/bin/env bash
# Builds the three functions and brings them to AWS. First once: functions/keys.sh, and `make wasm` for the checker.
# Usage: BACKEND_URL=... BACKEND_KEY=... BRANCH_ARN=... MACHINE_IMAGE=... PAGES=https://a.example,https://b.example functions/deploy.sh
set -euo pipefail
export AWS_PAGER="" AWS_REGION=${AWS_REGION:-us-east-1}
: "${BACKEND_URL:?}" "${BACKEND_KEY:?}" "${BRANCH_ARN:?}" "${MACHINE_IMAGE:?}" "${PAGES:?}"
cd "$(dirname "$0")"
STACK=1994-is-typing

for f in checker gatekeeper sweep; do pnpm --filter "$f" run build; done

# The code goes through a bucket of its own. The books have another one.
CODE=$(aws s3api list-buckets --query "Buckets[?starts_with(Name, '$STACK-code-')].Name | [0]" --output text)
if [ "$CODE" = None ]; then
  CODE=$STACK-code-$(openssl rand -hex 4)
  aws s3api create-bucket --bucket "$CODE" > /dev/null
  aws s3api put-public-access-block --bucket "$CODE" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-lifecycle-configuration --bucket "$CODE" --lifecycle-configuration '{"Rules":[{"ID":"old","Status":"Enabled","Filter":{},"Expiration":{"Days":30}}]}'
fi
OUT=$(mktemp)
trap 'rm -f "$OUT"' EXIT
aws cloudformation package --template-file template.yaml --s3-bucket "$CODE" --output-template-file "$OUT" > /dev/null
aws cloudformation deploy --template-file "$OUT" --stack-name $STACK --capabilities CAPABILITY_IAM --no-fail-on-empty-changeset --tags project=$STACK \
  --parameter-overrides "BackendUrl=$BACKEND_URL" "BackendKey=$BACKEND_KEY" "BranchArn=$BRANCH_ARN" "MachineImage=$MACHINE_IMAGE" "Pages=$PAGES"
aws cloudformation describe-stacks --stack-name $STACK --query 'Stacks[0].Outputs[].[OutputKey,OutputValue]' --output text
