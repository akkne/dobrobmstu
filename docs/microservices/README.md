# Документация микросервиса

Реализован [сервис SSO](sso/README.md) на ASP.NET Core и PostgreSQL.

После принятия решения о границе сервиса выберите единое имя каталога. Из корня репозитория подготовьте файлы для этого имени (пример для Bash):

```bash
read -r -p 'Имя нового сервиса: ' service_name
if [[ "$service_name" =~ ^[a-z][a-z0-9_]*$ ]] &&
   [[ ! -e "backend/$service_name" && ! -e "docs/microservices/$service_name" && ! -e "tests/$service_name" ]]; then
  mkdir "backend/$service_name" &&
    cp -R docs/microservices/_template "docs/microservices/$service_name" &&
    cp -R tests/_template "tests/$service_name"
fi
```

В README сервиса опишите фактическую ответственность, среду, запуск и проверку. В api-schema.md зафиксируйте предоставляемые методы и события, в database-schema.md — принадлежащие сервису данные и миграции. Сверяйте общедоступные операции с [контрактом портала](../api-schema.md). Тесты разделены по [правилам тестирования](../../tests/README.md).
