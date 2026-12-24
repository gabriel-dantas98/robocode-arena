# Robocode Arena

Jogo de tanques 3D multiplayer no navegador, hospedado pelo seu time com containers. Seus colegas abrem o link e jogam, sem instalar nada.

```bash
docker compose up -d --build
```

Abra **http://localhost:7610**. Para jogar com o time, use o IP ou o domínio da máquina no lugar de `localhost`.

Para jogar pela internet, veja [Cloudflare Tunnel](docs/DEPLOY.md#jogar-pela-internet-com-cloudflare-tunnel): um comando gera o link.

| Endereço | O que é |
|---|---|
| `/` | Jogo novo: mata-mata solo e em times, com 8 tanques, 4 mapas, até 12 por sala e bots |
| `/g/CODIGO` | Convite direto para uma sala |
| `/classic` | Robocode original: programe um bot e assista à batalha |
| `/lab` | Editor do Clássico, para criar e testar bots |

## Como jogar

| Ação | Teclado e mouse | Controle |
|---|---|---|
| Mover | WASD ou setas | Analógico esquerdo |
| Mirar | Mouse | Analógico direito |
| Atirar | Botão esquerdo | RT |
| Dash | Espaço | A |
| Super | Botão direito ou E | LB |
| Placar / Menu | Tab / Esc | Select / Start |

Cada tanque homenageia uma tecnologia. Causar dano carrega o Super.

| Tanque | Papel | Super |
|---|---|---|
| Rust | Linha de frente | **Borrow Checker:** toma posse dos tiros que receberia e os devolve |
| Go | Mobilidade | **go func():** tiros em todas as direções |
| Python | Dano contínuo, com veneno | **import antigravity:** salta paredes e cai com impacto |
| Docker | Suporte pesado | **Compose Up:** escudo para você e os aliados próximos |
| Kubernetes | Controle | **ReplicaSet:** sobe pods que atiram sozinhos |
| Terraform | Artilharia por cima das paredes | **terraform destroy:** marca uma área e a explode |
| Lambda | Assassino | **Scale to Zero:** some, e o próximo ataque causa o dobro |
| Prometheus | Atirador | **Alertmanager:** revela os inimigos e dispara alertas teleguiados |

- **Evolução:** eliminações e assistências sobem a versão do seu tanque, em semver: assistência é patch, eliminação é minor e evolução é major (de v1.0.0 a v4.0.0 LTS). Cada major dá mais vida e dano, muda o visual e libera uma melhoria: mais munição (v2), ataque melhor (v3) e Super melhor (v4 LTS). Derrubar alguém mais evoluído vale mais.
- **Munição:** as cargas voltam sozinhas.
- **Nuvens:** escondem quem está dentro, até atirar, levar dano ou um inimigo chegar perto.
- **Recuperação:** a vida volta depois de 4 s fora de combate.
- **Mapas:** Datacenter, Dashboard do Grafana, Cluster Kubernetes e Landscape da CNCF. As caixas quebram.

O esconderijo é aplicado no navegador: o servidor envia a posição de todos, então um cliente modificado consegue ver quem está na nuvem.

## Desenvolvimento do jogo

```bash
cd apps/game
bun install
bun run dev:server   # API e WebSocket em :7620
bun run dev:client   # em outro terminal; abra http://localhost:7621
```

```bash
bun run check && bun run test
```

| Pasta | Conteúdo |
|---|---|
| `src/shared` | Regras, mapas, balanceamento (`content.ts`), bots e protocolo. Roda no servidor e no navegador |
| `src/server` | Salas, HTTP e WebSocket. O servidor decide movimento, tiros e placar |
| `src/client` | Three.js, predição, som sintetizado e telas |

Testes no navegador, com uma partida curta no servidor:

```bash
cd apps/game && bun run build && GAME_MATCH_SECONDS=20 bun run start
```

```bash
cd e2e && bun install && GAME_ONLY=1 LOBBY_URL=http://127.0.0.1:7620 bunx playwright test game
```

Teste de carga com 40 clientes: `bun run load` em `apps/game`, com o servidor no ar.

Design: [jogo base e próximas etapas](docs/superpowers/specs/2026-12-23-arena-jogo-base-design.md) e [elenco, evolução e mapas](docs/superpowers/specs/2026-12-24-elenco-tech-e-evolucao.md). Hospedagem: [docs/DEPLOY.md](docs/DEPLOY.md).

---

# Robocode Clássico

Lobby para dinâmicas de time com [Robocode Tank Royale](https://robocode.dev/). Os comandos abaixo rodam só o Clássico.

**Contrato:** a partida roda 100% na engine oficial (`robocode-tankroyale-runner` 1.0.2). Nossa abstração é só lobby (sala, nick, cor, **chassis visual**, zip, ready/play) + observer no browser para o projetor. Chassis **não** altera física — é skin.

## Arquitetura

```
players ──zip──▶ lobby (Bun/Hono) ──botPaths──▶ engine sidecar (Ktor)
                      │                              │
                      │ SSE room                     │ BattleRunner.embeddedServer()
                      ▼                              ▼
                 browser lobby              Robocode server + bots
                      │
                      └── WS ticks ──▶ canvas observer (skins)
```

## Pré-requisitos

| Tool | Notas |
|---|---|
| **Java 21+** | `brew install openjdk@21` |
| **Bun** | lobby + scripts |
| Runtimes dos bots | Node/tsx (TS), `python3`, `dotnet` conforme zip |
| (opcional) ngrok | link público pra sala |

```bash
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export PATH="$JAVA_HOME/bin:$PATH"
```

## Lab IDE

Playground solo em **`/lab`**: editor (TS / Java / Python) → **Deploy** → você vs 3 clones Easy/Medium/Hard.

Playstyles prontos (dropdown): **Starter**, **Rammer**, **Spinner**, **Tracker**, **Walls** — mesmos exemplos nas 3 langs.

- Abrir/Salvar local via File System Access (Chromium)
- Spec: `docs/superpowers/specs/2026-07-24-lab-ide-design.md`
- Python local: `pip3 install robocode-tank-royale==1.0.2`
- Java: precisa JDK 21 (`javac`)

## Subir tudo (workshop)


### Opção A — one-shot

```bash
cd /path/to/robocode-arena
bash scripts/dev.sh          # engine :7601 (Xmx768m) + lobby :7610
# outro terminal, opcional:
bun scripts/tunnel.ts
```

Abrir no projetor: **http://127.0.0.1:7610**

Parar: `bash scripts/stop.sh`

### Opção B — dois terminais

```bash
# 1) engine
export JAVA_HOME=/opt/homebrew/opt/openjdk@21/libexec/openjdk.jdk/Contents/Home
export PATH="$JAVA_HOME/bin:$PATH"
cd apps/engine
./gradlew installDist --no-daemon   # só na 1ª vez / após mudar Kotlin
ENGINE_PORT=7601 JAVA_OPTS="-Xmx768m -XX:+UseG1GC" \
  ./build/install/robocode-arena-engine/bin/robocode-arena-engine

# 2) lobby
cd apps/lobby
bun install
LOBBY_PORT=7610 LOBBY_MAX_PLAYERS=40 ENGINE_URL=http://127.0.0.1:7601 \
  bun run src/server/index.ts
```

### Env úteis

| Var | Default | Uso |
|---|---|---|
| `ENGINE_PORT` | `7601` | HTTP/WS do sidecar |
| `ENGINE_XMX` | `768m` | heap do engine (`dev.sh`) |
| `ENGINE_MAX_BOTS` | `220` | hard refuse (após rebuild) |
| `LOBBY_PORT` | `7610` | UI |
| `LOBBY_MAX_PLAYERS` | `40` | soft cap da sala |
| `ENGINE_URL` | `http://127.0.0.1:7601` | lobby → engine |
| `PUBLIC_URL` | — | base do link (ngrok) |

**Workshop safe:** ≤40 players. Não rode matriz 500 com outras apps abertas (cliff ~200 pass / 500 fail neste Mac 16GB).

## Fluxo do dia

1. Owner cria lobby → copia link (ou ngrok)
2. Cada player: nick + **cor** + **chassis** (Segfault / Stack Overflow / Tech Debt / It Works™ / Bikeshed) + upload zip
3. Ready → owner Play
4. Observer no browser (LIVE + arena) no projetor

### Zip do bot

`BotName/BotName.json` + um de:

| Ext | Lang |
|---|---|
| `.ts` / `.js` | TypeScript / JavaScript |
| `.java` / `.jar` | Java |
| `.py` | Python |
| `.cs` / `.csproj` | C# |

JSON: `name`, `version`, `authors`.

Deps TS compartilhadas: `bots/node_modules` (já linkadas no extract).

## Chassis (skins — piadas de eng)

| ID | Nome | Piada |
|---|---|---|
| `segfault` | Segfault | Undefined behavior com lagartas |
| `stackoverflow` | Stack Overflow | Copia a resposta aceita sem ler o resto |
| `techdebt` | Tech Debt | Monólito: todo mundo depende, ninguém mexe |
| `docker` | It Works™ | "Roda em qualquer lugar" (cite essa frase) |
| `bikeshed` | Bikeshed | Discute a cor; o build fica pra depois |

Vibe r/ProgrammerHumor · definidos em `apps/lobby/src/shared/tanks.ts` + draw em `client/tanks.js`.  
Só canvas — **Battle Runner não sabe disso**.

## Fixtures & gravação

```bash
# zips e2e
bots/fixture/zips/{AlphaBot,BravoBot,CharlieBot}.zip

# gravar partida completa (engine+lobby no ar)
bun scripts/record-match.ts
# → recordings/match-<timestamp>.webm
```

## E2E

```bash
cd e2e && bun install && bunx playwright install chromium
# engine+lobby up
LOBBY_URL=http://127.0.0.1:7610 bunx playwright test lobby lab
```

Artefatos: `e2e/artifacts/`.

## Scale matrix

```bash
# stubs JVM leves (-Xmx32m por bot)
bun scripts/scale/generate-stubs.ts 500   # se ainda não gerou
bun scripts/scale/run-matrix.ts --sizes 3,10,40          # leve
# bun scripts/scale/run-matrix.ts --sizes 100,200 --merge  # pesado
```

Resultados: `docs/SCALE.md` + `data/scale-results/`.

## Estrutura

```
apps/lobby/     Bun + Hono + client (lobby + observer)
apps/engine/    Ktor wrapper → BattleRunner 1.0.2
bots/           stubs, fixtures, node_modules da API TS
scripts/        dev.sh, stop.sh, record-match, scale, tunnel
e2e/            Playwright
recordings/     webm de partidas
docs/SCALE.md   matriz de carga
```

## Deploy

Ver **[docs/DEPLOY.md](./docs/DEPLOY.md)**.

Resumo:
- **Workshop:** `bash scripts/dev.sh` + `bun scripts/tunnel.ts` (ngrok)
- **VPS:** `docker compose up -d --build` → jogo novo em `:7610`, Clássico em `:7610/classic`
- **Railway (smoke):** https://arena-production-1bcf.up.railway.app — ver `docs/DEPLOY.md` Opção 2
- **Não** roda em Vercel/serverless (bots = processos OS no mesmo host da engine)

```bash
docker compose up -d --build
# http://localhost:7610
```

| Sintoma | Fix |
|---|---|
| `ERR_CONNECTION_REFUSED :7610` | lobby down → `bun run src/server/index.ts` |
| bots TS `ERR_MODULE_NOT_FOUND` | `cd bots && bun install` (symlink no upload) |
| battle “already in progress” | engine serializa 1 battle; espere ENDED |
| Mac sem RAM | `bash scripts/stop.sh`; não rode N≥100 |
| MIME JS quebrado | `/client/*.js` deve vir `text/javascript` (já no server) |
