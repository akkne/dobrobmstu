from collections.abc import Awaitable, Callable

from aiokafka import AIOKafkaConsumer, AIOKafkaProducer

TOPIC = "telegram.schedule.v1"
GROUP = "telegram-schedule-bot-v1"


class KafkaPublisher:
    def __init__(self, producer: AIOKafkaProducer) -> None:
        self.producer = producer

    async def publish(self, key: bytes) -> None:
        await self.producer.send_and_wait(TOPIC, key=key, value=b"1")


async def consume(
    consumer: AIOKafkaConsumer, deliver: Callable[[bytes | None], Awaitable[None]]
) -> None:
    async for record in consumer:
        await deliver(record.key)
        await consumer.commit()
