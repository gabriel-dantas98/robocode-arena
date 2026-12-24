# Infra Arena

Jogo multiplayer 3D no navegador, com batalha de tanques e um modo FPS, hospedado pelo seu time com containers. Seus colegas abrem o link e jogam, sem instalar nada.

```bash
docker compose up -d --build
```

Abra **http://localhost:7610**. Para jogar com o time, use o IP ou o domínio da máquina no lugar de `localhost`.

Para jogar pela internet sem máquina própria, [publique na Cloudflare](docs/DEPLOY.md#cloudflare). Cabe no plano grátis. A nossa versão está em **https://infra-arena.gabsdevops.workers.dev**.

| Endereço | O que é |
|---|---|
| `/` | Tanques, solo ou em times (9 tanques, 4 mapas, até 12 por sala), FPS todos contra todos e Gun Game (até 10). Bots completam as vagas |
| `/g/CODIGO` | Convite direto para uma sala |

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
| OpenTelemetry | Canhão perfurante, em forma de telescópio | **Distributed Trace:** feixe que atravessa paredes e revela quem acerta |

- **Evolução:** eliminações e assistências sobem a versão do seu tanque, em semver: assistência é patch, eliminação é minor e evolução é major (de v1.0.0 a v4.0.0 LTS). Cada major dá mais vida e dano, muda o visual e libera uma melhoria: mais munição (v2), ataque melhor (v3) e Super melhor (v4 LTS). Derrubar alguém mais evoluído vale mais.
- **Munição:** as cargas voltam sozinhas.
- **Nuvens:** escondem quem está dentro, até atirar, levar dano ou um inimigo chegar perto.
- **Recuperação:** a vida volta depois de 4 s fora de combate.
- **Mapas:** Datacenter, Dashboard do Grafana, Cluster Kubernetes e Landscape da CNCF. As caixas quebram.

O esconderijo é aplicado no navegador: o servidor envia a posição de todos, então um cliente modificado consegue ver quem está na nuvem.

## FPS

Primeira pessoa, todos contra todos, em um cluster Kubernetes de dois andares. Vence quem fizer 20 eliminações ou estiver na frente depois de 5 minutos.

| Ação | Teclado e mouse | Controle |
|---|---|---|
| Mover e mirar | WASD e mouse | Analógicos |
| Atirar / Aproximar | Botão esquerdo / direito | RT / LT |
| Pular / Dash | Espaço / Shift | A / B |
| Trocar arma | 1, 2, 3, Q ou roda | Y |

| Arma | Tipo | Onde |
|---|---|---|
| Go | Metralhadora, munição infinita | Você já começa com ela |
| Rust | Escopeta | Em quatro pontos do mapa |
| Lambda | Sniper que carrega antes de atirar. Depois do primeiro tiro fica quente e sai mais rápido | No topo do control plane |

Bases verdes lançam para o andar de cima. O botão direito aproxima a mira; na Lambda, vira luneta. A versão do robô sobe com eliminações, como nos tanques. Sensibilidade e campo de visão ficam em Opções. O canto superior esquerdo mostra FPS e atraso da rede (ms), nos dois modos; dá para desligar em Opções.

**Quem decide o quê:** mira, movimento, efeito do tiro e aviso de acerto aparecem no navegador, na hora. A decisão sobre acerto, dano e munição é do servidor, que volta até 400 ms no tempo para conferir o que estava na sua tela. Nos testes com rede simulada, isso cobre 220 ms de atraso com oscilação de 40 ms. O preço é ser atingido, às vezes, logo depois de se esconder. O servidor envia a posição de todos, então um cliente modificado consegue ver através das paredes.

Quem cai recebe um erro ligado à tecnologia que derrubou, como OOMKilled ou `panicked at unwrap()`. Cabeça é Kernel panic, e três quedas seguidas sem derrubar ninguém viram CrashLoopBackOff. Vale nos tanques também; a lista fica em `src/shared/errors.ts`.

### Gun Game

No mesmo mapa, todos começam com a mesma arma e ganham a próxima a cada 3 eliminações: Go, Rust, Docker (contêiner que explode), OpenTelemetry (três tiros por disparo) e Lambda. Vence quem completar as cinco, com 15 eliminações. A munição não acaba e a versão do robô não dá vantagem. A ordem e a quantidade ficam em `LADDER` e `RUNG`, em `src/shared/fps/content.ts`; se mudar, ajuste a meta de `gungame` em `src/shared/content.ts`.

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
| `src/shared` | Regras, mapas, balanceamento (`content.ts`), bots e protocolo. Roda no servidor e no navegador. O FPS fica em `fps/`, aqui e em `src/client` |
| `src/server` | Salas, HTTP e WebSocket. O servidor decide movimento, tiros e placar. `hub.ts` é o núcleo; `app.ts` é a entrada para Bun, e `deploy/cloudflare/worker.ts`, para a Cloudflare |
| `src/client` | Three.js, predição, som sintetizado e telas |

Testes no navegador, com uma partida curta no servidor:

```bash
cd apps/game && bun run build && GAME_MATCH_SECONDS=20 bun run start
```

```bash
cd e2e && bun install && ARENA_URL=http://127.0.0.1:7620 bunx playwright test
```

Para conferir a versão publicada, aponte `ARENA_URL` para o endereço dela e rode `bunx playwright test -g "próprio tiro|primeira vez|inexistente|FPS: o tiro"`. O teste do tiro soma 150 ms de rede e mede quanto o projétil demora para aparecer na tela.

Teste de carga com 40 clientes: `bun run load` em `apps/game`, com o servidor no ar.

Design: [jogo base e próximas etapas](docs/superpowers/specs/2026-12-23-arena-jogo-base-design.md) e [elenco, evolução e mapas](docs/superpowers/specs/2026-12-24-elenco-tech-e-evolucao.md). Hospedagem: [docs/DEPLOY.md](docs/DEPLOY.md).
