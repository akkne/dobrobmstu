# Установка и запуск burmalstu на Android

Сборка APK предназначена для Android 7.0 и новее. Она содержит код приложения и запускается без Expo Go, Metro и подключения к компьютеру.

## Установка на телефон

1. Получите APK от команды проекта или соберите его по инструкции ниже. Скопируйте APK на телефон и откройте его в приложении «Файлы».
2. Если Android запросит разрешение на установку приложений из этого источника, включите его для «Файлов». Вернитесь к APK и нажмите «Установить».
3. Откройте [проверку демонстрационного Gateway](https://burmalstu.tail888b4e.ts.net:8443/health/ready) в браузере телефона. Если видите `{"status":"ready"}`, сервер доступен. Если страница не открывается, подключите Tailscale под аккаунтом с доступом к серверу и повторите проверку. [Tailscale для Android](https://tailscale.com/docs/install/android)
4. Откройте burmalstu и войдите под выданной вам учётной записью портала.

## Установка по USB или на эмулятор

На телефоне включите «Отладку по USB» в параметрах разработчика, подключите кабель и подтвердите запрос на отладку. Для проверки на компьютере запустите виртуальное устройство в **Android Studio → Device Manager**.

```sh
adb devices -l
adb install -r app/android/app/build/outputs/apk/release/app-release.apk
adb shell am start -n ru.burmalstu.mobile/.MainActivity
```

Команды запускаются из корня репозитория. Если APK находится в другом каталоге, укажите его путь. Если `adb devices` показывает несколько устройств, добавьте `-s <идентификатор>` перед командой `install` или `shell`. При `INSTALL_FAILED_UPDATE_INCOMPATIBLE` старая версия подписана другим ключом. Удалите старое приложение и повторите установку. Удаление сбрасывает локальные данные.

## Сборка из репозитория

Нужны Node.js 22.13 или новее, JDK 17, Android SDK Platform 37, Build-Tools 37.0.0, Platform-Tools и NDK 27.1.12297006. Установите компоненты в **Android Studio → SDK Manager** и примите лицензии SDK. Укажите каталог JDK 17 в `JAVA_HOME`, каталог Android SDK в `ANDROID_HOME` и добавьте `$ANDROID_HOME/platform-tools` в `PATH`. [Компоненты Android SDK](https://developer.android.com/tools/sdkmanager)

Из корня репозитория выполните на Mac или Linux:

```sh
cd app
npm ci
export EXPO_PUBLIC_API_URL='https://burmalstu.tail888b4e.ts.net:8443/'
npx expo prebuild --platform android --no-install
cd android
./gradlew :app:assembleRelease
```

Готовый APK находится в `app/android/app/build/outputs/apk/release/app-release.apk` относительно корня репозитория. При смене Gateway замените значение `EXPO_PUBLIC_API_URL` и пересоберите APK. Сборка с локальной подписью предназначена для ручной установки. Сборка для распространения через Google Play описана в [README приложения](README.md#сборка-для-другого-устройства-без-этого-mac).

## Проверка после установки

Войдите под тестовым студентом. На «Главной» должны загрузиться данные учётной записи. Откройте «Календарь», выберите занятие и проверьте, что открывается его карточка. После полного закрытия и повторного запуска снова должен открыться портал, пока сессия действительна.
