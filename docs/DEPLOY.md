# Deploy do Infra Arena

Referência das opções. Primeira vez? Siga o [passo a passo](SELF-HOST.md).

- **[Cloudflare](#cloudflare):** hospedado lá, sem máquina sua ligada. É o caminho para jogar pela internet.
- **[Docker Compose](#docker-compose):** na sua infraestrutura.
- **[Imagem pronta, Kubernetes, systemd e Fly.io](SELF-HOST.md#outros-jeitos-de-subir):** no passo a passo.
- **[Imagem e chart](#imagem-e-chart):** como são publicados.
- **[Capacidade](#capacidade):** quantas pessoas cada opção aguenta.

## Cloudflare

Os arquivos saem da borda e um Durable Object roda o mesmo servidor do contêiner. Cabe no plano grátis. Precisa de Node.js 22 ou mais novo.

```bash
cd deploy/cloudflare
npm ci
npm run client
npx cf auth login
npm run deploy
```

O endereço sai no fim: `https://infra-arena.<sua-conta>.workers.dev`. Para usar um domínio da conta, acrescente `domains: ["arena.exemplo.com"]` ao `worker` em `cloudflare.config.ts` e publique de novo.

- **Limite grátis:** 100 mil requisições por dia no Durable Object. Cada jogador gasta cerca de 5.500 por hora, o que dá umas 18 horas de jogo somadas por dia, como 8 pessoas por 2 h. Passou disso, o jogo para até as 21h de Brasília. O plano Workers Paid, de US$ 5 por mês, tira esse teto diário e cobra o excedente.
- **Atraso:** a Cloudflare não roda Durable Objects na América do Sul; a instância fica no leste dos EUA. O seu tanque responde na hora, porque o cliente prevê o movimento, mas tiros e inimigos chegam com o atraso da ida e volta.
- **Publicar de novo** encerra as partidas em andamento.
- **Acesso:** qualquer pessoa com o endereço entra.
- **Testar sem publicar:** `npx cf build && npx vite preview`. O runtime é o mesmo.

## Docker Compose

Requisitos: Docker com Compose 2.24 ou mais novo, 1 vCPU e 1 GB de RAM.

```bash
docker compose up -d --build
```

| Serviço | Papel | Porta publicada |
|---|---|---|
| `gateway` | Caddy: compressão e HTTPS opcional | 7610 |
| `game` | Servidor do jogo | nenhuma |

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

### Pela internet com Cloudflare Tunnel

Alternativa com menos atraso, se houver uma máquina ligada perto dos jogadores.

Roda na sua máquina e sai pela Cloudflare com HTTPS, de graça e sem abrir portas.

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
- Reiniciar o `game` encerra as partidas em andamento. Nada é gravado em disco nesta versão.

### Segurança

Não há login: quem alcança a porta pode jogar. Para restringir, use a rede interna, uma VPN ou um proxy com autenticação, como o Cloudflare Access.

## Imagem e chart

O workflow `.github/workflows/publicar.yml` roda quando o jogo ou o chart mudam. Em cada PR, monta a imagem, instala o chart em um cluster kind e confere se o jogo responde. Na `main`, publica no `ghcr.io`:

| Pacote | Tags |
|---|---|
| `ghcr.io/gabriel-dantas98/infra-arena` | `latest`, `1.0` e `1.0.N`, com N crescente |
| `oci://ghcr.io/gabriel-dantas98/charts/infra-arena` | `1.0.N`, presa à imagem de mesma versão |

O `1.0` vem de `apps/game/package.json`. Mudou o chart? Rode `deploy/kubernetes/gerar.sh` para atualizar o manifesto; o workflow falha se os dois divergirem.

Em um fork, os endereços continuam apontando para este repositório: troque `image.repository` em `values.yaml` e `image` em `fly.toml`.

## Capacidade

| Onde | Limite medido | Uso recomendado |
|---|---|---|
| Docker ou Bun, FPS | 800 pessoas, com um núcleo a 97% | até 400 |
| Docker ou Bun, tanques | 500 pessoas, com um núcleo a 94%; com 600 as jogadas já atrasam | até 250 |
| Cloudflare | 40 pessoas no site, sem perda de ritmo. No runtime local, 100 passam e 200 não | até 40, o padrão |

Medido em 24/12/2026 com `bun run load`: salas de 10 clientes que andam e atiram sem parar, 10 a 15 s por degrau. O servidor Bun rodou fora do contêiner, em uma máquina de 4 núcleos que também gerava a carga. A simulação usa um núcleo só, então mais núcleos não aumentam o limite; um núcleo mais rápido, sim.

- **Mudar o teto:** o padrão é de 40 pessoas e 20 salas. Suba `GAME_MAX_CONNECTIONS` e `GAME_MAX_ROOMS`, tanto no `.env` do Docker quanto no ambiente do `npm run deploy` da Cloudflare.
- **Rede:** cerca de 25 kB/s por pessoa no FPS e 33 kB/s nos tanques, sem contar compressão. São 100 Mbit/s para 400 pessoas no FPS.
- **Memória:** até 75 MB no Bun em todos os testes.
- **Cloudflare:** todas as salas dividem um Durable Object, que tem [limite flexível de 1.000 mensagens por segundo](https://developers.cloudflare.com/durable-objects/platform/limits/). Cada pessoa envia 30, então 40 pessoas já passam um pouco dele. Para ir além, o caminho é um objeto por sala. No plano grátis, a cota diária acaba antes: 40 pessoas a consomem em menos de 30 minutos.
