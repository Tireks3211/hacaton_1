# Smart Warehouse — автономная клиент-серверная система

Проект WMS с отдельным центральным сервером, Windows Desktop-клиентом и Android-приложением. Система рассчитана на автономную локальную сеть без интернета.

## Быстрые ссылки

- [Полная инструкция запуска](wms/инструкция.md)
- [Сервер FastAPI + PostgreSQL](server/README.md)
- [Архитектура локальной сети](docs/architecture-lan.md)
- [Windows и Android клиенты](docs/client-apps.md)
- [Сборка Android APK](docs/android-app.md)
- [Pull Request с реализацией](https://github.com/Tireks3211/hacaton_1/pull/1)

## Компоненты

- Сервер: отдельный Windows-компьютер, Docker Compose, FastAPI и PostgreSQL.
- Desktop: Electron + React.
- Android: Capacitor + React.
- Сеть: отдельный автономный Wi-Fi-роутер без WAN/интернета.
- Все устройства работают с одной базой на сервере через HTTP API и WebSocket.
