# Архитектура покер-планирования

Интернет-комната на четырёх игроков. Ведущий тоже голосует. Каждый браузер запускает свой экземпляр приложения.

## Развёртывание в нотации C4

```mermaid
%%{init: {"theme": "neutral", "flowchart": {"wrappingWidth": 220}}}%%
flowchart TB
    pages["GitHub Pages<br/>Внешний сервис · выдача HTML, CSS и JS"]
    peer["PeerServer Cloud<br/>Внешний сервис · сигнализация"]
    stun["Google STUN<br/>Внешний сервис · определение адреса"]

    subgraph room["Покер планирование · интернет-комната"]
        host["Игрок 1 · ведущий<br/>Браузер · JS, sessionStorage<br/>Хранит комнату, открывает карты"]
        guest1["Игрок 2 · гость<br/>Браузер · JS, sessionStorage"]
        guest2["Игрок 3 · гость<br/>Браузер · JS, sessionStorage"]
        guest3["Игрок 4 · гость<br/>Браузер · JS, sessionStorage"]
        host <-->|WebRTC DataChannel| guest1
        host <-->|WebRTC DataChannel| guest2
        host <-->|WebRTC DataChannel| guest3
    end

    pages -.->|HTTPS · статические файлы| room
    room -.->|WSS · SDP и ICE| peer
    room -.->|STUN · сетевые адреса| stun
```

Браузеры подключаются к PeerServer по WSS[^wss] и обмениваются через него SDP[^sdp] и ICE-кандидатами[^ice].

## Установка соединения и вход

Показан вход одного гостя. Ведущий повторяет этот процесс для каждого из трёх гостей.

```mermaid
%%{init: {"theme": "neutral"}}%%
sequenceDiagram
    participant H as Браузер ведущего
    participant P as PeerServer Cloud
    participant G as Браузер гостя
    H->>P: Регистрирует ID комнаты
    H-->>G: Передаёт одноразовую ссылку PP2 вне приложения
    G->>P: Отправляет SDP offer
    P->>H: Передаёт offer
    H->>P: Отправляет SDP answer
    P->>G: Передаёт answer
    Note over H,G: PeerServer передаёт ICE-кандидатов. STUN помогает определить адреса. Открывается WebRTC DataChannel.
    G->>H: invite-init (playerId, nonce гостя)
    H-->>G: resume-challenge (nonce ведущего, HMAC)
    G->>H: resume-proof (HMAC, имя)
    H-->>G: welcome (playerId, ключ места)
    H-->>G: state (лобби)
```

Браузеры проверяют HMAC[^hmac] с секретом приглашения и отпечатками текущего канала. После входа ведущий гасит ссылку. Ключ места используется для возврата в комнату.

## Закрытое голосование и раскрытие карт

Сообщения гостям идут по трём отдельным каналам. Голос ведущего обрабатывается в его браузере.

```mermaid
%%{init: {"theme": "neutral"}}%%
sequenceDiagram
    participant H as Браузер ведущего
    participant G as Браузеры гостей × 3
    H-->>G: state (задача, номер раунда, колода)
    G->>H: vote (номер раунда, хеш карты с солью)
    H-->>G: state (у кого выбрана карта)
    H->>G: open (номер раунда, хеш этого гостя)
    G-->>H: vote-reveal (номер раунда, карта, соль)
    Note over H,G: Ведущий пересчитывает SHA-256 и сверяет хеш. Если ответов не хватает, раскрытие ждёт до 10 секунд.
    H-->>G: state (открытые карты, настройки расчёта)
    Note over H,G: Каждый браузер рассчитывает итог из открытых карт и настроек.
```

## Восстановление комнаты

Показан возврат гостя после обновления той же вкладки. Если обновился ведущий, его вкладка сначала восстанавливает комнату и снова регистрирует её ID.

```mermaid
%%{init: {"theme": "neutral"}}%%
sequenceDiagram
    participant H as Браузер ведущего
    participant G as Браузер гостя
    G->>G: Читает ключ места, снимок раунда и свой выбор из sessionStorage
    Note over H,G: Браузеры заново открывают WebRTC DataChannel через PeerServer и ICE.
    G->>H: resume-init (playerId, nonce гостя)
    H-->>G: resume-challenge (nonce ведущего, HMAC)
    G->>H: resume-proof (HMAC по ключу места)
    H-->>G: resumed
    H-->>G: state (текущий раунд)
    Note over H,G: Если это тот же раунд и голосование продолжается, гость повторно отправляет сохранённый хеш.
```

Ведущий проверяет, что место ещё существует. При смене раунда гость сбрасывает сохранённый выбор. В локальном режиме браузеры обмениваются кодами вручную, а после обновления гостю нужно новое приглашение. TURN в интернет-режиме не настроен.

[Код комнаты и голосования](game.js) · [Подключение и восстановление](recovery.js) · [Модель комнаты и хеширование](room.js)

[^wss]: **WSS (`wss://`)** — WebSocket поверх TLS. Браузеры используют это защищённое соединение с PeerServer для обмена служебными сообщениями при настройке WebRTC. [RFC 6455](https://www.rfc-editor.org/rfc/rfc6455.html)
[^sdp]: **SDP (Session Description Protocol)** — формат описания параметров соединения. Гость отправляет предложение (`offer`), ведущий возвращает ответ (`answer`). В этих описаниях браузеры согласуют параметры будущего канала WebRTC. [RFC 8866](https://www.rfc-editor.org/rfc/rfc8866.html)
[^ice]: **ICE (Interactive Connectivity Establishment)** — механизм поиска рабочего сетевого маршрута между браузерами. Они обмениваются возможными адресами и портами, проверяют пары и выбирают ту, по которой удаётся установить связь. [RFC 8445](https://www.rfc-editor.org/rfc/rfc8445.html)
[^hmac]: **HMAC (Hash-based Message Authentication Code)** — проверочный код, вычисляемый с общим секретным ключом. В покере браузеры с помощью HMAC-SHA-256 подтверждают, что знают секрет приглашения или ключ места. Проверка привязана к текущему каналу WebRTC. [RFC 2104](https://www.rfc-editor.org/rfc/rfc2104.html)
