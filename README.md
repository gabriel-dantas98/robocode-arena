<p align="center">
  <img src="docs/assets/header.svg" alt="Infra Arena" width="100%">
</p>

<p align="center">
  Tiro multiplayer no navegador, com as ferramentas que você usa no trabalho.<br>
  FPS, Gun Game e batalha de tanques. Abra o link e jogue, sem instalar nada.
</p>

<p align="center">
  <a href="https://infra-arena.gabsdevops.workers.dev"><b>Jogar agora</b></a> ·
  <a href="https://gabriel-dantas98.github.io/robocode-arena/">Página do jogo</a> ·
  <a href="https://gabriel-dantas98.github.io/robocode-arena/bastidores.html">Bastidores</a> ·
  <a href="#hospede-o-seu">Hospede o seu</a> ·
  <a href="#fps">FPS</a> ·
  <a href="#tanques">Tanques</a> ·
  <a href="#desenvolvimento">Desenvolvimento</a>
</p>

<p align="center">
  <a href="https://gabriel-dantas98.github.io/robocode-arena/#trailer"><img src="docs/assets/trailer.jpg" alt="Assistir ao trailer" width="100%"></a><br>
  <a href="https://gabriel-dantas98.github.io/robocode-arena/#trailer">Assistir ao trailer (1 min, com som)</a>
</p>

| | |
|---|---|
| ![FPS no cluster Kubernetes](docs/assets/fps-cluster.jpg) | ![FPS na AWS](docs/assets/fps-aws.jpg) |
| **FPS**, no cluster em que os pods caem e sobem | **AWS us-east-1**, portais entre as zonas |
| ![FPS na Azure](docs/assets/fps-azure.jpg) | ![FPS na Oracle](docs/assets/fps-oracle.jpg) |
| **Azure**, ilhas no céu: não caia | **Oracle**, a auditoria vê tudo e muda o labirinto |
| ![FPS no Oncall](docs/assets/fps-oncall.jpg) | ![Batalha de tanques](docs/assets/tanques.jpg) |
| **Oncall**, o fogo toma o chão e só o gráfico escapa: this is fine | **Tanques**, solo ou em times |

| Modo | Pessoas | Como vence |
|---|---|---|
| FPS | até 10 | 20 eliminações, todos contra todos |
| Gun Game | até 10 | Passar pelas nove armas, uma a cada 2 eliminações |
| Tanques | até 12 | Mais eliminações, solo ou em times |

Bots completam as vagas. Para chamar alguém, crie uma sala e mande o link `/g/CODIGO`.

## Hospede o seu

```bash
docker compose up -d --build
```

Abra **http://localhost:7610**. Para jogar com o time, use o IP ou o domínio da máquina no lugar de `localhost`.

O **[passo a passo](docs/SELF-HOST.md)** vai da máquina vazia ao link para o time, com HTTPS, túnel e o que fazer quando algo falha. Sem máquina própria, [publique na Cloudflare](docs/SELF-HOST.md#sem-servidor-cloudflare); cabe no plano grátis.

Há também [imagem pronta, Helm chart, manifestos de Kubernetes, systemd e Fly.io](docs/SELF-HOST.md#outros-jeitos-de-subir).

Variáveis, operação e [quantas pessoas cada opção aguenta](docs/DEPLOY.md#capacidade) estão em [docs/DEPLOY.md](docs/DEPLOY.md).

## FPS

| Ação | Teclado e mouse | Controle |
|---|---|---|
| Mover e mirar | WASD e mouse | Analógicos |
| Atirar / Aproximar | Botão esquerdo / direito | RT / LT |
| Pular / Dash | Espaço / Shift | A / B |
| Trocar arma | 1 a 9, Q ou roda | Y |
| Granada | G | RB |
| Marreta | F | X |

A granada é a **ForkBomb**: quica, explode 1,5 s depois de lançada e pega quem estiver à vista em até 4,5 m, menos quem lançou. São 2 por vida e mais 1 a cada eliminação, até 3. Não existe no Gun Game. Os números ficam em `NADE`, em `src/shared/fps/content.ts`.

Bases verdes lançam para o andar de cima. O botão direito aproxima a mira; na LambdaSniper, vira luneta. A versão do robô sobe com eliminações, como nos tanques. Sensibilidade e campo de visão ficam em Opções. O canto superior esquerdo mostra FPS e atraso da rede (ms), nos dois modos; dá para desligar em Opções.

Quem cai recebe um erro ligado à tecnologia que derrubou, como OOMKilled ou `panicked at unwrap()`. Cabeça é Kernel panic, e três quedas seguidas sem derrubar ninguém viram CrashLoopBackOff. Vale nos tanques também; a lista fica em `src/shared/errors.ts`.

### Armas

| Arma | Estilo | Destaque |
|---|---|---|
| GoGun | Metralhadora | Munição infinita; todos nascem com ela |
| Rustgun | Escopeta | Nove chumbos, para perto |
| LambdaSniper | Sniper | Carrega antes de atirar; o tiro seguinte sai mais rápido |
| Dockzooka | Lança-contêiner | Explode no impacto |
| OTelescope | Rifle de sinais | Três tiros por disparo |
| Pystol | Revólver | Poucos tiros, cada um dói muito |
| K8sMiniGun | Minigun | Gira antes de atirar e deixa você mais lento |
| PrometheusFireGun | Lança-chamas | Muito dano até uns 5 m, nada além de 11 m |
| TerraformHammer | Marreta | Sempre com você; o golpe avança e pega todos à frente |

A GoGun e a TerraformHammer vêm com o robô; as outras ficam no mapa. Os números estão em `WEAPONS`, em `src/shared/fps/content.ts`.

### Mapas

| Mapa | Proposta |
|---|---|
| Cluster Kubernetes | Vivo: 20 pods mudam de lugar durante a partida, e um node pode ficar `NotReady` |
| AWS us-east-1 | Portais ligam as quatro zonas ao balanceador, no centro. Dá para atirar através deles, e as rotas mudam a cada 25 s |
| On-premise | Fechado, com teto, corredores de racks e uma passarela; bom para briga de perto |
| Azure | Ilhas no céu, ligadas por pontes e trampolins. Não há chão: a mureta segura quem anda, mas quem pula para fora está eliminado |
| Oracle | Data center em labirinto. A cada 28 s vem a auditoria, que mostra todos através das paredes por 4 s; depois, as partições mudam de lugar |
| Oncall | Dentro de um dashboard, de plantão. As barras do gráfico sobem e descem com você em cima. A cada 36 s o pager toca, e o fogo se espalha pelo chão inteiro antes de apagar |

No cluster, a cada 8 s alguns pods caem e outros sobem em lugares vagos, sempre com 3 s de aviso: vermelho vai cair, amarelo vai subir. Quem estiver no lugar de um pod novo sobe com ele. De cinco em cinco trocas, um node sai do ar, perde todos os pods e volta duas trocas depois. As regras ficam em `src/shared/fps/pods.ts`.

Na Azure, a queda conta para quem acertou você nos 6 s anteriores. Se ninguém acertou, ninguém pontua. O mapa define a altura mortal em `abyss`.

Na AWS, cada zona tem uma porta, e cada porta sai em uma face do balanceador, no centro. Passam jogadores, tiros e granadas, com a mesma velocidade; a cor da moldura no centro diz a zona de destino. A vista do outro lado aparece na porta mais próxima, menos na qualidade baixa.

Na Oracle, um aviso aparece 3 s antes da auditoria e, enquanto o olho está aberto, faixas amarelas no chão mostram onde vai subir partição. Quem estiver em cima é empurrado para o lado.

No Oncall, o fogo conta para quem acertou por último, como a queda na Azure. Enquanto ele toma o chão, ninguém renasce embaixo.

Rotas, barras, partições, auditoria e fogo saem só do relógio da partida, então servidor, navegador e bots chegam ao mesmo mapa em cada tick, sem mandar nada pela rede. As regras ficam em `src/shared/fps/live.ts`.

O jogo rápido sorteia o mapa, e a sala deixa escolher. As plantas ficam em `src/shared/fps/maps.ts` (a do cluster, em `content.ts`) e a aparência em `src/client/fps/themes.ts`.

### Gun Game

Nos mesmos mapas, todos começam com a mesma arma e ganham a próxima a cada 2 eliminações: GoGun, Rustgun, K8sMiniGun, Dockzooka, PrometheusFireGun, OTelescope, Pystol, LambdaSniper e, por fim, a marreta TerraformHammer. Vence quem completar as nove, com 18 eliminações. A munição não acaba e a versão do robô não dá vantagem. A ordem e a quantidade ficam em `LADDER` e `RUNG`, em `src/shared/fps/content.ts`; se mudar, ajuste a meta de `gungame` em `src/shared/content.ts`.

## No celular

Abra o mesmo link e jogue com a tela deitada. Vale nos três modos, na mesma sala de quem está no computador.

| | FPS e Gun Game | Tanques |
|---|---|---|
| Lado esquerdo | Anda | Anda |
| Lado direito | Gira a câmera | Mira e atira enquanto arrasta; um toque rápido acerta o mais próximo |
| Botões | Atirar, Pular, Dash, Mira e granada | Dash e Super |
| Trocar arma / Placar | Toque no nome da arma / nos pontos | Toque nos pontos |

O FPS atira sozinho quando a mira passa sobre alguém (dá para desligar em Opções) e segura um pouco a mira perto do alvo. O dano é conferido pelo servidor como o de todo mundo. O celular começa na qualidade baixa, e a resolução cai sozinha se os quadros não acompanharem.

No Android, o jogo abre em tela cheia. No iPhone, use Compartilhar → Adicionar à Tela de Início para tirar a barra do Safari.

O código fica em `src/client/touch.ts` e `src/client/fps/assist.ts`.

## Tanques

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

## Desenvolvimento

A página do projeto, com os bastidores do jogo, fica em `docs/` (`index.html` e `bastidores.html`) e é HTML puro. Para ver, rode `python3 -m http.server -d docs` e abra http://localhost:8000.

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

### Rede

**Quem decide o quê:** mira, movimento, efeito do tiro e aviso de acerto aparecem no navegador, na hora. A decisão sobre acerto, dano e munição é do servidor, que volta até 400 ms no tempo para conferir o que estava na sua tela. Nos testes com rede simulada, isso cobre 220 ms de atraso com oscilação de 40 ms. O preço é ser atingido, às vezes, logo depois de se esconder. O servidor envia a posição de todos, então um cliente modificado consegue ver através das paredes e, nos tanques, dentro das nuvens.

### Teste de carga

Com o servidor no ar, em `apps/game`:

```bash
bun run load http://127.0.0.1:7620 20 40 fps
```

Os argumentos são endereço, segundos, clientes e modo (`fps`, `gungame`, `ffa` ou `teams`). Acima de 40 clientes, suba o servidor com `GAME_MAX_CONNECTIONS` e `GAME_MAX_ROOMS` maiores. Os resultados estão em [Capacidade](docs/DEPLOY.md#capacidade).

Design: [jogo base e próximas etapas](docs/superpowers/specs/2026-12-23-arena-jogo-base-design.md) e [elenco, evolução e mapas](docs/superpowers/specs/2026-12-24-elenco-tech-e-evolucao.md).
