# Hospede o Infra Arena em 10 minutos

Do zero até o time jogando na sua máquina. Ao final você tem um endereço para mandar no chat, e quem abrir já joga, sem instalar nada.

Este passo a passo usa Docker Compose. Se outro caminho combina mais com você:

| Você tem | Use |
|---|---|
| Docker, e não quer clonar nada | [Só a imagem](#só-a-imagem) |
| Um cluster Kubernetes | [Helm](#kubernetes-com-helm) ou [kubectl](#kubernetes-só-com-kubectl) |
| Um Linux sem Docker | [systemd](#sem-docker-com-systemd) |
| Nenhuma máquina, e quer de graça | [Cloudflare](#sem-servidor-cloudflare) |
| Nenhuma máquina, e quer menos atraso no Brasil | [Fly.io](#flyio-em-são-paulo) |

## 1. Prepare a máquina

Qualquer Linux, Mac ou Windows com WSL serve. Você precisa de:

- 1 vCPU e 1 GB de RAM livre;
- Git;
- Docker com Compose 2.24 ou mais novo.

Confira a versão do Compose:

```bash
docker compose version
```

## 2. Suba o jogo

```bash
git clone https://github.com/gabriel-dantas98/robocode-arena.git infra-arena
```

```bash
cd infra-arena
```

```bash
docker compose up -d --build
```

São dois contêineres: `game`, o servidor do jogo, e `gateway`, um Caddy que recebe as conexões. Só o `gateway` abre porta, a 7610.

## 3. Confira

```bash
curl http://localhost:7610/api/game/health
```

A resposta começa com `{"ok":true`. Abra **http://localhost:7610**, escolha **FPS** e jogue contra os bots.

## 4. Chame o time

Escolha conforme onde as pessoas estão.

### Todo mundo na mesma rede ou VPN

Descubra o IP da máquina. No Linux:

```bash
hostname -I
```

Mande `http://SEU-IP:7610`. Se não abrir para os outros, libere a porta 7610 (TCP) no firewall da máquina.

### Gente fora da rede, só por hoje

Um túnel da Cloudflare dá um link HTTPS temporário, sem conta e sem abrir portas:

```bash
docker compose -f docker-compose.yml -f docker-compose.online.yml up -d --build tunnel
```

```bash
docker compose -f docker-compose.yml -f docker-compose.online.yml logs tunnel | grep trycloudflare.com
```

O endereço muda a cada reinício. Para um fixo, veja [Cloudflare Tunnel](DEPLOY.md#pela-internet-com-cloudflare-tunnel).

### Endereço fixo, com o seu domínio

Aponte o domínio para a máquina, deixe as portas 80 e 443 livres e abertas, e suba com HTTPS. O certificado sai sozinho:

```bash
ARENA_DOMAIN=arena.exemplo.com docker compose -f docker-compose.yml -f docker-compose.https.yml up -d --build
```

> **Não há login.** Quem alcança o endereço pode jogar. Para fechar, use a rede interna, uma VPN ou um proxy com autenticação.

## 5. Jogue junto

- **Entrar rápido:** todo mundo escolhe o mesmo modo no menu e cai na mesma sala pública.
- **Sala do time:** alguém clica em **Criar sala**, escolhe modo e mapa, copia o link e manda. Bots completam as vagas.

## Dia a dia

Atualizar para a versão mais nova (encerra as partidas em andamento):

```bash
git pull
```

```bash
docker compose up -d --build
```

Ver os logs:

```bash
docker compose logs -f game
```

Desligar:

```bash
docker compose down
```

Se você subiu com HTTPS ou túnel, repita os mesmos `-f` em todos esses comandos.

Para mudar a porta ou os limites, copie `.env.example` para `.env`, edite e suba de novo. As opções estão em [Docker Compose](DEPLOY.md#docker-compose).

## Algo deu errado?

| O que aparece | O que fazer |
|---|---|
| `port is already allocated` | Outro programa usa a 7610. Suba com outra: `ARENA_PORT=8080 docker compose up -d --build` |
| Abre na sua máquina, mas não na dos outros | Firewall, ou o link foi com `localhost` em vez do IP |
| A página abre e o jogo não conecta | Há um proxy no caminho. Ele precisa permitir WebSocket e manter o cabeçalho `Host`; se não der, defina `GAME_ALLOWED_ORIGINS` com o endereço público |
| Jogo travado, com FPS baixo | Em **Opções**, reduza a qualidade. Ligue também a aceleração por hardware do navegador |
| Ping alto para todos | Deixe a máquina perto dos jogadores e ligada por cabo |
| O `game` reinicia ou não sobe | Veja o motivo com `docker compose logs game` |

## Outros jeitos de subir

Todos rodam o mesmo servidor, com as mesmas [variáveis](DEPLOY.md#docker-compose). Mantenha **uma instância só**: as salas vivem na memória, e com duas os colegas com o mesmo link cairiam em servidores diferentes.

### Só a imagem

Sem clonar nem compilar. A imagem serve a página e o jogo na mesma porta, sem banco nem volume, em amd64 e arm64:

```bash
docker run -d --name infra-arena -p 7610:7620 --restart unless-stopped ghcr.io/gabriel-dantas98/infra-arena:latest
```

No Compose que você já tem:

```yaml
services:
  infra-arena:
    image: ghcr.io/gabriel-dantas98/infra-arena:latest
    ports: ["7610:7620"]
    restart: unless-stopped
```

`latest` acompanha a `main`. Para fixar uma versão, use uma das tags numeradas, como `1.0.N`, da [lista de pacotes](https://github.com/gabriel-dantas98?tab=packages&repo_name=robocode-arena).

### Kubernetes com Helm

Precisa de Helm 3.8 ou mais novo:

```bash
helm install arena oci://ghcr.io/gabriel-dantas98/charts/infra-arena
```

O chart cria um pod e um Service, e mostra no fim como abrir o jogo. Para o time entrar por um domínio, ligue o Ingress:

```bash
helm upgrade --install arena oci://ghcr.io/gabriel-dantas98/charts/infra-arena --set ingress.enabled=true --set ingress.className=nginx --set ingress.host=arena.exemplo.com
```

O Ingress precisa aceitar WebSocket e ter tempo limite de conexão ociosa acima de 60 s. As opções estão em [`values.yaml`](../deploy/helm/infra-arena/values.yaml). Atualizar encerra as partidas em andamento.

### Kubernetes só com kubectl

```bash
kubectl apply -f https://raw.githubusercontent.com/gabriel-dantas98/robocode-arena/main/deploy/kubernetes/infra-arena.yaml
```

```bash
kubectl port-forward svc/infra-arena 7610:80
```

O jogo abre em **http://localhost:7610**. O [arquivo](../deploy/kubernetes/infra-arena.yaml) sai do Helm chart e não traz Ingress.

### Sem Docker, com systemd

Em um Linux com Git, instale o [Bun](https://bun.sh) para todos os usuários:

```bash
curl -fsSL https://bun.sh/install | sudo BUN_INSTALL=/usr/local bash
```

```bash
sudo git clone https://github.com/gabriel-dantas98/robocode-arena.git /opt/infra-arena
```

```bash
cd /opt/infra-arena/apps/game && sudo bun install --frozen-lockfile && sudo bun run build
```

```bash
sudo cp /opt/infra-arena/deploy/systemd/infra-arena.service /etc/systemd/system/ && sudo systemctl enable --now infra-arena
```

O jogo abre na porta 7610, sobe com a máquina e roda com um usuário sem privilégios. As variáveis vão em `/etc/infra-arena.env`; os logs, em `journalctl -u infra-arena`.

### Fly.io, em São Paulo

Para jogar pela internet com menos atraso que na Cloudflare, que roda nos EUA. Precisa de conta com cartão e do [flyctl](https://fly.io/docs/flyctl/install/). A máquina desliga quando ninguém está jogando.

> Este caminho ainda não foi testado de ponta a ponta.

```bash
cd deploy/fly
```

```bash
fly launch --copy-config --no-deploy --name NOME-DO-SEU-APP
```

```bash
fly deploy --ha=false
```

O `--ha=false` importa: sem ele, o Fly cria duas máquinas.

## Sem servidor: Cloudflare

O jogo inteiro cabe no plano grátis da Cloudflare. Precisa de uma conta e de Node.js 22 ou mais novo.

```bash
cd deploy/cloudflare
```

```bash
npm ci
```

```bash
npm run client
```

```bash
npx cf auth login
```

```bash
npm run deploy
```

O endereço sai no fim: `https://infra-arena.<sua-conta>.workers.dev`. Franquia, atraso e domínio próprio estão em [Cloudflare](DEPLOY.md#cloudflare).

## Quantas pessoas cabem?

O padrão é 40, e um núcleo aguentou 800 nos testes de FPS. Os números estão em [Capacidade](DEPLOY.md#capacidade).
