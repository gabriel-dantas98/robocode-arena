# Deploy do Infra Arena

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

### Jogar pela internet com Cloudflare Tunnel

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
