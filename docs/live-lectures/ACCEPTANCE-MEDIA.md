# Приёмка транспорта аудиолекций

## Запуск

Поднимите [стенд конференции](RUN.md). Для проверки нужны тестовый администратор SSO и Chromium. Из корня репозитория выполните следующие команды. В LIVE_TEST_ADMIN_EMAIL и LIVE_TEST_ADMIN_PASSWORD передайте реквизиты локального тестового администратора.

```bash
export COMPOSE_FILE=compose.yaml:compose.live.yaml:compose.media.yaml
certdir=$(mktemp -d)
docker compose cp live-edge:/data/caddy/certificates/local/localhost/localhost.crt "$certdir/edge.crt"
docker compose cp live-edge:/data/caddy/pki/authorities/local/root.crt "$certdir/ca.crt"
export LIVE_TEST_EDGE_CERT="$certdir/edge.crt"
cd frontend/calling
npm ci
npx playwright install chromium
npx playwright test -c playwright.live.config.ts transport.spec.ts
```

[Тест транспорта](../../frontend/calling/tests-live/transport.spec.ts) создаёт отдельные учётные записи преподавателя и студента, приглашение и комнату. Chromium публикует тестовый микрофон через WebRTC. Слушатель получает Opus только по входящему транспорту. Тест сверяет выбранную ICE-пару, полученные пакеты, положительную энергию декодированного звука и ответ на обращение к соединению другого участника. Для TLS проверяется ключ локального сертификата. Тест завершает комнату и удаляет созданные аккаунты.

## Результат на локальном стенде 9 декабря 2026 г.

| Путь | Результат Chromium на стороне студента |
| --- | --- |
| Прямое соединение | ICE prflx, адрес SFU 127.0.0.1. При первой положительной выборке получено 10 пакетов, totalAudioEnergy 0,06 |
| Только TURN по UDP | ICE relay, relayProtocol udp. Получено 10 пакетов, totalAudioEnergy 0,06 |
| Только TURN по TLS/TCP | ICE relay, relayProtocol tls. Получено 9 пакетов, totalAudioEnergy 0,07 |

Все маршруты прошли через рабочие Janus VideoRoom и coturn. Для каждого пути сервер вернул 404 при попытке слушателя продлить соединение ведущего. В последнем сценарии слушатель поддерживал присутствие, но прекратил продление медиа. После истечения 45-секундной аренды сервер вернул 410, список участников показал ожидание звука, а счётчик входящих RTP-пакетов перестал расти. Вся проверка заняла 48 секунд. Числа пакетов в таблице относятся к началу воспроизведения.

В отдельном прогоне двухстраничного интерфейса Playwright измерил ненулевой PCM у слушателя, а после модераторского отключения — ноль. Отдельный контейнер контроллера аварийно остановили сигналом SIGKILL во время публикации. Janus продолжал работать. При старте единственный избранный контроллер уничтожил прежние сессии SFU до допуска клиентов. Старый lease вернул 404, счётчик принимающей стороны остановился на 58 пакетах, затем Chromium сообщил disconnected. Изолированный прогон использовал тот же класс управления медиа с тестовым источником авторизации.

## Сигнализация по HTTP/3 и TCP

Следующие команды требуют сборку curl с HTTP/3. Проверьте наличие HTTP3 в выводе `curl --version`. Переменная certdir задаётся в команде подготовки выше.

```bash
for protocol in --http3-only --http2 --http1.1; do
  curl "$protocol" --cacert "$certdir/ca.crt" -sS -o /dev/null \
    -w '%{http_version} %{http_code}\n' https://localhost:8443/api/v1/users/me
done
```

Проверено через порт 8443. Клиент aioquic с проверкой имени localhost и локального CA получил по QUIC ALPN h3, TLS 1.3 с TLS_AES_128_GCM_SHA256 и HTTP 401 от SSO. По TCP тот же URL вернул 401 с HTTP/2 и HTTP/1.1. В конфигурации Caddy отключён QUIC 0-RTT. При повторном соединении TLS возобновился по билету; ранние данные не принимались. Эту проверку выполняет [проба HTTP/3](../../e2e/live_http3.py). Для повторения из корня репозитория выполните:

```bash
python3 -m venv "$certdir/venv"
"$certdir/venv/bin/pip" install aioquic==1.9.3
"$certdir/venv/bin/python" e2e/live_http3.py --ca "$certdir/ca.crt"
```

Для реального входа используйте тот же origin с сессией SSO. Сертификат TURN отдельно проверен для localhost с тем же доверенным CA на TCP 5349.

## Сеть стенда

Caddy завершает TLS и принимает сигнализацию по TCP и UDP. Публикация браузера передаёт один sendonly audio transceiver, Janus выбирает Opus. Слушатель согласует единственный recvonly audio. Медиа идёт по DTLS-SRTP. Для компьютеров в локальной сети задайте LIVE_MEDIA_IP равным доступному IPv4 узла, LIVE_PUBLIC_HOST равным имени из DNS и LIVE_PORTAL_ORIGIN равным полному HTTPS-адресу. Установите корневой сертификат стенда в доверенное хранилище тестового устройства.

| Сервис | Доступ с устройств |
| --- | --- |
| Caddy | 8443 UDP для QUIC и 8443 TCP для резервного HTTPS |
| Janus | 20000–20255 UDP для прямого ICE |
| coturn | 3478 UDP/TCP и 5349 TLS/TCP |
| Внутренняя сеть медиа | Адрес relay 10.228.92.11, разрешённый peer Janus 10.228.92.10. Порты распределения 21000–21255 используются внутри Docker |

HTTP и административный API Janus находятся внутри сети медиа. SFU выделен для одного избранного контроллера. Caddy обновляет локальный сертификат, вспомогательный контейнер копирует сертификат и ключ в отдельный том TURN, а coturn перечитывает их по SIGUSR2. Рабочие TURN-реквизиты подписываются после проверки доступа, срок — один час. Перед истечением браузер пересоздаёт соединение. Проверка 30-минутной нагрузки и проверка часовой ротации — отдельные измерения.

[Протоколы подключения к Janus](https://janus.conf.meetecho.com/docs/rest.html) · [Модель VideoRoom](https://janus.conf.meetecho.com/docs/videoroom.html) · [Настройки coturn](https://github.com/coturn/coturn/blob/master/examples/etc/turnserver.conf)
