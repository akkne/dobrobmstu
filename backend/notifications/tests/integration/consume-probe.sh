#!/usr/bin/env bash
set -euo pipefail

# Запускайте на своём тестовом Compose-проекте с работающим notifications.
topic=notifications.probe
group=notifications-probe
kafka_cli() {
  docker compose exec -T kafka "/opt/kafka/bin/$1.sh" --bootstrap-server kafka:9092 "${@:2}"
}

partition_end() {
  kafka_cli kafka-get-offsets --topic "$topic" | awk -F: '$2 == 0 {print $3}'
}

# Одна партиция позволяет сравнить смещение опубликованной пробы со смещением группы.
kafka_cli kafka-topics --create --if-not-exists --topic "$topic" --partitions 1 --replication-factor 1
before=$(partition_end)
[[ "$before" =~ ^[0-9]+$ ]]
printf 'probe-%s\n' "$$" | kafka_cli kafka-console-producer --topic "$topic" --sync --command-property acks=all
end_offset=$(partition_end)
if ! [[ "$end_offset" =~ ^[1-9][0-9]*$ ]] || (( end_offset <= before )); then
  echo "Probe was not appended." >&2
  exit 1
fi

for attempt in {1..20}; do
  if kafka_cli kafka-consumer-groups --group "$group" --describe |
      awk -v group="$group" -v topic="$topic" -v offset="$end_offset" \
        '$1 == group && $2 == topic && $3 == 0 && $4 ~ /^[0-9]+$/ && $4 >= offset {seen=1} END {exit !seen}'; then
    echo "Consumer group $group committed through offset $end_offset."
    exit 0
  fi
  sleep 1
done

docker compose logs --tail 30 notifications >&2
exit 1
