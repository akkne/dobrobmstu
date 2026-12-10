#!/bin/sh
set -eu
umask 077

case "$NEWS_S3_BUCKET" in
  *[!a-z0-9-]* | '') echo "Invalid NEWS_S3_BUCKET." >&2; exit 1 ;;
esac
test "$MINIO_ROOT_USER" != "$NEWS_S3_ACCESS_KEY"
mc alias set news http://news-minio:9000 "$MINIO_ROOT_USER" "$MINIO_ROOT_PASSWORD" >/dev/null
mc mb --ignore-existing "news/$NEWS_S3_BUCKET"
mc anonymous set none "news/$NEWS_S3_BUCKET"
cat > /tmp/news-service-policy.json <<POLICY
{
  "Version": "2012-10-17",
  "Statement": [
    {"Effect":"Allow","Action":["s3:GetBucketLocation"],"Resource":["arn:aws:s3:::$NEWS_S3_BUCKET"]},
    {"Effect":"Allow","Action":["s3:GetObject","s3:PutObject","s3:DeleteObject"],"Resource":["arn:aws:s3:::$NEWS_S3_BUCKET/news/*"]}
  ]
}
POLICY
mc admin policy create news news-service /tmp/news-service-policy.json
mc admin user add news "$NEWS_S3_ACCESS_KEY" "$NEWS_S3_SECRET_KEY" >/dev/null
mc admin policy attach news news-service --user "$NEWS_S3_ACCESS_KEY" >/dev/null
