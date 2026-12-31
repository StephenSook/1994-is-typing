#!/bin/bash
# Spike 2b: one private bucket, one build role, one machine image. Safe to run again.
# Usage: setup.sh FOLDER   (FOLDER holds Dockerfile, server.py, old.py, dosbox.tar.xz and program/)
set -euo pipefail
export AWS_PAGER="" AWS_DEFAULT_REGION=us-east-1
NAME=1994-is-typing-spike-2b
SRC=$1
BUCKET=$(aws s3api list-buckets --query "Buckets[?starts_with(Name, '$NAME-')].Name | [0]" --output text)
if [ "$BUCKET" = None ]; then
  BUCKET=$NAME-$(openssl rand -hex 4)
  aws s3api create-bucket --bucket "$BUCKET" > /dev/null
  aws s3api put-public-access-block --bucket "$BUCKET" --public-access-block-configuration BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
  aws s3api put-bucket-tagging --bucket "$BUCKET" --tagging 'TagSet=[{Key=project,Value=1994-is-typing}]'
fi
if ! aws iam get-role --role-name $NAME-build > /dev/null 2>&1; then
  aws iam create-role --role-name $NAME-build --tags Key=project,Value=1994-is-typing --assume-role-policy-document \
    '{"Version":"2012-10-17","Statement":[{"Effect":"Allow","Principal":{"Service":"lambda.amazonaws.com"},"Action":"sts:AssumeRole"}]}' > /dev/null
fi
aws iam put-role-policy --role-name $NAME-build --policy-name build --policy-document "{\"Version\":\"2012-10-17\",\"Statement\":[
  {\"Effect\":\"Allow\",\"Action\":\"s3:GetObject\",\"Resource\":\"arn:aws:s3:::$BUCKET/*\"},
  {\"Effect\":\"Allow\",\"Action\":[\"logs:CreateLogGroup\",\"logs:CreateLogStream\",\"logs:PutLogEvents\"],\"Resource\":\"arn:aws:logs:us-east-1:*:log-group:/aws/lambda-microvms/$NAME*\"}]}"
ROLE=$(aws iam get-role --role-name $NAME-build --query Role.Arn --output text)
ZIP=$(mktemp -d)/machine.zip
(cd "$SRC" && zip -qr "$ZIP" Dockerfile server.py old.py dosbox.tar.xz program)
KEY=$(shasum -a 256 "$ZIP" | cut -c1-16).zip
aws s3 cp --only-show-errors "$ZIP" "s3://$BUCKET/$KEY"
sleep 8 # a new role needs a moment before a service may use it
ARGS=(--code-artifact "uri=s3://$BUCKET/$KEY" --base-image-arn arn:aws:lambda:us-east-1:aws:microvm-image:al2023-1 --build-role-arn "$ROLE"
  --cpu-configurations architecture=X86_64 --resources minimumMemoryInMiB=512
  --hooks 'port=9000,microvmImageHooks={ready=ENABLED,readyTimeoutInSeconds=300,validate=ENABLED,validateTimeoutInSeconds=120},microvmHooks={run=ENABLED,runTimeoutInSeconds=30,resume=ENABLED,resumeTimeoutInSeconds=10,suspend=ENABLED,suspendTimeoutInSeconds=10,terminate=ENABLED,terminateTimeoutInSeconds=10}')
ARN=$(aws lambda-microvms list-microvm-images --query "items[?name=='$NAME'].imageArn | [0]" --output text)
if [ "$ARN" != None ]; then
  aws lambda-microvms update-microvm-image --image-identifier "$ARN" "${ARGS[@]}" --query '[state,imageVersion]' --output text
else
  aws lambda-microvms create-microvm-image --name $NAME "${ARGS[@]}" --tags project=1994-is-typing --query '[state,imageVersion]' --output text
fi
