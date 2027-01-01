#!/usr/bin/env bash
# Brings the picture of the machine to AWS and waits until it can be started. Safe to run again: it makes a new version of the same picture.
# It starts no machine, so it costs only the build and some megabytes of storage.
# Usage: machine/deploy.sh FOLDER   (the folder that machine/build.sh made). The last line is the value for MACHINE_IMAGE of functions/deploy.sh.
set -euo pipefail
export AWS_PAGER="" AWS_REGION=${AWS_REGION:-us-east-1}
export AWS_DEFAULT_REGION=$AWS_REGION
NAME=1994-is-typing-machine
SRC=$1
ACCOUNT=$(aws sts get-caller-identity --query Account --output text)

BUCKET=$(aws s3api list-buckets --query "Buckets[?starts_with(Name, '1994-is-typing-code-')].Name | [0]" --output text)
if [ "$BUCKET" = None ]; then
  BUCKET=1994-is-typing-code-$(openssl rand -hex 4)
  aws s3api create-bucket --bucket "$BUCKET" > /dev/null
  aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-lifecycle-configuration --bucket "$BUCKET" --lifecycle-configuration '{"Rules":[{"ID":"old","Status":"Enabled","Filter":{},"Expiration":{"Days":30}}]}'
fi

# The build may read its own folder in this bucket and write its own log. Only our own account can ask for it.
if ! aws iam get-role --role-name $NAME-build > /dev/null 2>&1; then
  aws iam create-role --role-name $NAME-build --tags Key=project,Value=1994-is-typing --assume-role-policy-document \
    "{\"Version\":\"2012-10-17\",\"Statement\":[{\"Effect\":\"Allow\",\"Principal\":{\"Service\":\"lambda.amazonaws.com\"},\"Action\":\"sts:AssumeRole\",\"Condition\":{\"StringEquals\":{\"aws:SourceAccount\":\"$ACCOUNT\"}}}]}" > /dev/null
  sleep 10 # a new role needs a moment before a service may use it
fi
aws iam put-role-policy --role-name $NAME-build --policy-name build --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[
  {\"Effect\":\"Allow\",\"Action\":\"s3:GetObject\",\"Resource\":\"arn:aws:s3:::$BUCKET/machine/*\"},
  {\"Effect\":\"Allow\",\"Action\":[\"logs:CreateLogGroup\",\"logs:CreateLogStream\",\"logs:PutLogEvents\"],\"Resource\":\"arn:aws:logs:$AWS_REGION:$ACCOUNT:log-group:/aws/lambda-microvms/$NAME*\"}]}"
ROLE=$(aws iam get-role --role-name $NAME-build --query Role.Arn --output text)

WORK=$(mktemp -d)
trap 'rm -rf "$WORK"' EXIT
(cd "$SRC" && zip -qrX "$WORK/machine.zip" Dockerfile begin.sh runner dosbox.tar.xz programs)
KEY=machine/$(shasum -a 256 "$WORK/machine.zip" | cut -c1-16).zip
aws s3 cp --only-show-errors "$WORK/machine.zip" "s3://$BUCKET/$KEY"

# All capabilities, because begin.sh shuts the old side in with a firewall. It takes every one of them away from the old program.
ARGS=(--code-artifact "uri=s3://$BUCKET/$KEY" --base-image-arn "arn:aws:lambda:$AWS_REGION:aws:microvm-image:al2023-1" --build-role-arn "$ROLE"
  --cpu-configurations architecture=X86_64 --resources minimumMemoryInMiB=512 --additional-os-capabilities ALL
  --hooks 'port=9000,microvmImageHooks={ready=ENABLED,readyTimeoutInSeconds=300,validate=ENABLED,validateTimeoutInSeconds=120},microvmHooks={run=ENABLED,runTimeoutInSeconds=30,resume=ENABLED,resumeTimeoutInSeconds=10,suspend=ENABLED,suspendTimeoutInSeconds=10,terminate=ENABLED,terminateTimeoutInSeconds=10}')
ARN=$(aws lambda-microvms list-microvm-images --query "items[?name=='$NAME'].imageArn | [0]" --output text)
if [ "$ARN" = None ]; then
  ARN=$(aws lambda-microvms create-microvm-image --name $NAME "${ARGS[@]}" --tags project=1994-is-typing --query imageArn --output text)
else
  aws lambda-microvms update-microvm-image --image-identifier "$ARN" "${ARGS[@]}" > /dev/null
fi
for _ in $(seq 120); do
  STATE=$(aws lambda-microvms get-microvm-image --image-identifier "$ARN" --query state --output text)
  case $STATE in
    CREATED | UPDATED) echo "$ARN"; exit 0 ;;
    *FAILED) echo "the build failed: see the log group /aws/lambda-microvms/$NAME" >&2; exit 1 ;;
  esac
  sleep 5
done
echo "still $STATE after 10 minutes" >&2
exit 1
