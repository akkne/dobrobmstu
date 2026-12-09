# Документация микросервиса

Паспорт, API и схема БД принадлежат сервису. Пример работающего сервиса — [SSO](../../backend/sso/docs/README.md).

После решения о создании сервиса выполните из корня репозитория

```bash
read -r -p 'Имя нового сервиса: ' service_name
if [[ "$service_name" =~ ^[a-z][a-z0-9_]*$ ]] && mkdir "backend/$service_name"; then
  mkdir -p "backend/$service_name"/{src,tests/unit,tests/integration}
  cp -R docs/microservices/_template "backend/$service_name/docs"
fi
```

| Каталог внутри сервиса | Содержимое |
| --- | --- |
| `src/` | Исходники и конфигурация сборки приложения, модели и миграции |
| `docs/` | В `README.md` укажите ответственность, зависимости, команды запуска и проверки. В `api-schema.md` опишите доступные операции, в `database-schema.md` — данные и миграции |
| `tests/unit/` | Изолированные проверки правил и сценариев |
| `tests/integration/` | Проверки HTTP, адаптеров и миграций на отдельной тестовой БД |

Обновляйте [общий API](../api-schema.md) при изменении интерфейса портала. Сквозные сценарии расположены в [тесты](../../tests/README.md).
