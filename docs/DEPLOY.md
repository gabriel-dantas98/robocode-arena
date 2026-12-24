# Deploy do Infra Arena

- **[Cloudflare](#cloudflare):** hospedado lá, sem máquina sua ligada. É o caminho para jogar pela internet.
- **[Docker Compose](#docker-compose):** na sua infraestrutura.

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
