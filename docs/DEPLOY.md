# Deploy — Robocode Arena

## Jogo completo com Docker Compose

Requisitos: Docker com Compose 2.24 ou mais novo, 2 vCPUs e 4 GB de RAM. O jogo novo usa pouco; a memória é para as batalhas do Clássico.

```bash
docker compose up -d --build
```

| Serviço | Papel | Porta publicada |
|---|---|---|
| `gateway` | Caddy: junta os dois jogos em um endereço | 7610 |
| `game` | Jogo novo | nenhuma |
| `classic` | Robocode original, que executa bots enviados | nenhuma |

Variáveis opcionais, no `.env`:

| Variável | Padrão | Uso |
|---|---|---|
| `ARENA_PORT` | 7610 | Porta publicada |
| `GAME_MAX_CONNECTIONS` | 40 | Pessoas conectadas ao mesmo tempo |
| `GAME_MAX_ROOMS` | 20 | Salas abertas |
| `GAME_MATCH_SECONDS` | 300 | Duração da partida |
| `GAME_ALLOWED_ORIGINS` | vazio | Origens extras, separadas por vírgula. Só é preciso se um proxy seu trocar o cabeçalho `Host` |

### HTTPS automático

Com um domínio apontando para a máquina e as portas 80 e 443 livres:

```bash
ARENA_DOMAIN=arena.exemplo.com docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build
```

### Atrás de um proxy que você já tem

Encaminhe para a porta 7610, preservando `Host` e permitindo WebSocket.

### Jogar pela internet com Cloudflare Tunnel

Roda na sua máquina e sai pela Cloudflare com HTTPS, de graça e sem abrir portas. Só o jogo novo é publicado; o Clássico não, porque executa código enviado por usuários.

**Link temporário**, sem conta na Cloudflare:

```bash
docker compose -f docker-compose.yml -f docker-compose.online.yml up -d --build tunnel
```

```bash
docker compose -f docker-compose.yml -f docker-compose.online.yml logs tunnel | grep trycloudflare.com
```

Mande o endereço para o time. Ele muda a cada reinício e não tem garantia de disponibilidade.

**Endereço fixo no seu domínio**: no painel da Cloudflare, crie um túnel, aponte o hostname público para `http://game:7620` e guarde o token no `.env` como `TUNNEL_TOKEN`. Depois:

```bash
docker compose -f docker-compose.yml -f docker-compose.online.yml up -d --build tunnel-fixo
```

- **Atraso:** as jogadas passam pela máquina que hospeda. Use uma perto dos jogadores, ligada por cabo.
- **Acesso:** qualquer pessoa com o endereço entra. Para restringir, coloque o Cloudflare Access na frente do endereço fixo.
- **Parar:** o mesmo comando com `down` no lugar de `up -d --build tunnel`.

### Operação

- Saúde: `GET /api/game/health` mostra salas, conexões e tempo de simulação. `tickMsP99` deve ficar abaixo de 8.
- Logs em JSON: `docker compose logs -f game`.
- Só o jogo novo, sem o Clássico: `docker compose up -d --build gateway game`.
- Reiniciar o `game` encerra as partidas em andamento. Nada é gravado em disco nesta versão.

### Segurança

Não há login: quem alcança a porta pode jogar. O `classic` **executa código enviado pelos usuários**. Mantenha o endereço na rede interna, em VPN ou atrás de um proxy com autenticação, e não o abra para a internet. Para jogar online, use o Cloudflare Tunnel acima, que publica só o jogo novo.

---

# Só o Clássico

As opções abaixo usam apenas a imagem da raiz do repositório. O deploy no Railway não inclui o jogo novo.

## Realidade

A engine é o **Battle Runner oficial**. Cada bot é um **processo OS** (Java/Node/Python/…).  
Por isso:

| Target | Serve? | Por quê |
|---|---|---|
| Mac local + ngrok | ✅ workshop | o que já usamos |
| VPS / Docker (1 máquina) | ✅ | é o serviço `classic` do Compose, acima |
| Fly.io / Railway (VM) | ✅ possível | precisa RAM (≥2–4GB) |
| Vercel / serverless | ❌ | sem spawn de bot JVM/Node persistente |
| K8s multi-pod | ⚠️ difícil | bot paths + server precisam do mesmo host |

**Regra:** lobby e engine (+ bots) no **mesmo host**. Lobby só orquestra; engine sobe o server Robocode e os `.sh` dos zips.

## Opção 0 — Dia do workshop (recomendado)

```bash
bash scripts/dev.sh
bun scripts/tunnel.ts   # ngrok → PUBLIC_URL
```

Projetor: `http://127.0.0.1:7610` · players: URL do tunnel.

Parar: `bash scripts/stop.sh`

## Opção 2 — Railway (smoke verified)

Single Docker service = lobby + engine + bot processes on one container.

```bash
# once (logged in)
cd robocode-arena
railway init -n robocode-arena -w "<workspace-id>"
railway add -s arena \
  --variables "ENGINE_PORT=7601" \
  --variables "ENGINE_URL=http://127.0.0.1:7601" \
  --variables "LOBBY_MAX_PLAYERS=20" \
  --variables "JAVA_OPTS=-Xmx512m -XX:+UseSerialGC"
railway service link arena
railway up -d -c
railway domain   # → https://….up.railway.app
railway variables set PUBLIC_URL=https://….up.railway.app
```

Config no repo: [`railway.toml`](../railway.toml) (Dockerfile builder + `/api/health`).

**Smoke (2026-07-24):**

- URL: https://arena-production-1bcf.up.railway.app
- `/api/health` → `engineOk: true`
- `LOBBY_URL=https://arena-production-1bcf.up.railway.app bun scripts/record-match.ts` → partida 3 bots `ended`

Notas:

- Precisa **≥2GB RAM** no serviço (ideal 4GB). Smoke usou `JAVA_OPTS=-Xmx512m`.
- Lobby honra `PORT` (Railway) e faz **proxy WS** `/api/battles/:id/ws` → engine interno (browser não fala com `:7601`).
- **Viewer nativo:** `/viewer/` (Tank Royale Viewer / Pixi) + proxy Observer `wss://…/tr` → server TR embutido (`TR_SERVER_PORT=7654`). Secret injetado no proxy (não vaza pro browser).
- Uploads são efêmeros sem volume; adicione `railway volume` se quiser persistir.
- Custo: plano Hobby/Pro conforme uso — não é free-tier confortável pra muitos bots.

## Opção 3 — Fly.io (sketch)

Precisa de **Fly Machine** com memória alta (não Free tier confortável).

```bash
# fly.toml minimal — ajuste memory
fly launch --no-deploy
fly scale memory 4096
fly deploy
```

`Dockerfile` na raiz já sobe engine+lobby no mesmo container.  
Custo e cold start: avalie vs VPS barato (Hetzner CX22 etc.).

## Opção 4 — Só lobby na cloud? Não

Separar lobby (Vercel) e engine (VPS) quebra o fluxo de zip→path local→`BotEntry.of(path)`.  
Dá pra fazer com volume compartilhado / object storage + sync, mas é overkill pro workshop.

## Checklist pré-deploy

- [ ] `bots/node_modules` instalável na imagem (`@robocode.dev/tank-royale-bot-api`, `tsx`)
- [ ] Java 21 no host/imagem
- [ ] `LOBBY_MAX_PLAYERS` ≤40 no workshop
- [ ] Não expor `:7601` publicamente sem necessidade
- [ ] Disco pra uploads + stubs

## Segurança (MVP)

- Owner token no header — não é auth forte
- Zips validados (path traversal / size) — ainda é código de terceiros rodando no host
- Em VPS: firewall só 80/443/22; rode como user não-root no compose se endurecer depois
- Confie só em players da sala (evento interno)

## O que não vai pro cloud “fácil”

Matriz 200–500 bots: precisa de máquina dedicada. Documentado em `docs/SCALE.md` (cliff ~200 neste Mac 16GB).

## Lab IDE (`/lab`)

Superfície solo (Monaco + Deploy) documentada em `docs/superpowers/specs/2026-07-24-lab-ide-design.md`.

Imagem Docker: **JDK 21** + `pip install robocode-tank-royale` (não só JRE).
