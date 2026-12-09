"""Source checkpoints in a compacted Kafka topic, one writer per bot installation."""

import json

from aiokafka import AIOKafkaConsumer, AIOKafkaProducer, TopicPartition

TOPIC = "telegram.calendar.checkpoints.v1"


class Snapshots:
    def __init__(self, producer: AIOKafkaProducer) -> None:
        self.producer = producer
        self.values: dict[str, tuple[int, str]] = {}

    async def restore(self, bootstrap: str) -> None:
        async with AIOKafkaConsumer(
            bootstrap_servers=bootstrap, enable_auto_commit=False
        ) as reader:
            partition = TopicPartition(TOPIC, 0)
            reader.assign([partition])
            await reader.seek_to_beginning(partition)
            end = (await reader.end_offsets([partition]))[partition]
            while await reader.position(partition) < end:
                batch = await reader.getmany(timeout_ms=1000)
                for record in batch.get(partition, []):
                    revision, snapshot = json.loads(record.value)
                    self.values[record.key.decode()] = revision, snapshot

    async def save(self, key: str, revision: int, snapshot: str) -> None:
        await self.producer.send_and_wait(
            TOPIC, key=key.encode(), value=json.dumps([revision, snapshot]).encode()
        )
        self.values[key] = revision, snapshot
