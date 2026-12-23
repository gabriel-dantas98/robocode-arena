# Arena: jogo base (etapa 1)

Status: aguardando revisão. O design geral foi aprovado em 2026-12-23.

## Objetivo

Um jogo de tanques 3D multiplayer no navegador, hospedado pelo time com Docker Compose. Um colega recebe um link, escolhe nick e tanque e entra na partida sem instalar nada.

A etapa 1 está pronta quando:

1. `docker compose up -d --build` sobe tudo e expõe uma única porta pública.
2. Duas pessoas em máquinas diferentes entram pelo mesmo link e jogam uma partida até o placar final.
3. Uma pessoa sozinha consegue jogar contra bots.
4. O Robocode atual (salas, Lab e viewer) continua funcionando, agora em `/classic`.

### Roteiro

| Etapa | Entrega |
|---|---|
| **1 (esta spec)** | Jogo base: mata-mata solo e em times |
| 2 | Domínio, Último Tanque, Horda, mais mapas e 2 classes |
| 3 | Contas, níveis, skins, ranking e replays, com Postgres |
| 4 | Bots de jogadores na arena, em sandbox |
| 5 | Várias instâncias, Kubernetes, métricas e app desktop |

Cada etapa terá spec e plano próprios.

### Fora da etapa 1

Contas, persistência, chat, toque em celular, replays, bots programados na arena nova e publicação na Steam. Reiniciar o servidor encerra as partidas em andamento.

## Gameplay

### Controles

A câmera é inclinada, vista de cima, e segue o tanque com leve antecipação na direção da mira.

| Ação | Teclado e mouse | Controle |
|---|---|---|
| Mover (relativo à câmera) | WASD ou setas | Analógico esquerdo |
| Mirar a torre | Mouse | Analógico direito |
| Atirar | Botão esquerdo | RT |
| Dash | Espaço | A |
| Habilidade | Botão direito ou E | LB |
| Placar | Tab | Select |
| Menu | Esc | Start |

O chassi gira para a direção do movimento. A torre gira de forma independente.

### Classes

A unidade de distância é `u`. Um tanque médio tem raio de 1 u. Estes são valores iniciais, definidos em um único arquivo de balanceamento.

| | Segfault | Stack Overflow | Tech Debt |
|---|---|---|---|
| Papel | Flanqueador | Longo alcance | Linha de frente |
| Vida | 80 | 100 | 160 |
| Velocidade (u/s) | 13 | 10 | 7,5 |
| Raio (u) | 0,9 | 1,0 | 1,25 |
| Dano por tiro | 12 | 28 | 22 |
| Intervalo de tiro | 0,22 s | 0,9 s | 0,6 s |
| Velocidade do tiro (u/s) | 34 | 52 | 30 |
| Ricochetes | 1 | 2 | 1 |
| Habilidade | **Ponteiro Nulo:** teleporta até 8 u na direção da mira | **Copia e Cola:** o próximo disparo sai triplo, em leque | **Legado:** reduz o dano recebido em 60% por 3 s |
| Recarga da habilidade | 8 s | 9 s | 12 s |

O teleporte para antes de paredes e nunca termina dentro de um obstáculo.

### Regras de combate

- **Dash:** 0,18 s a três vezes a velocidade, com recarga de 3 s. Não dá invulnerabilidade.
- **Tiro:** é um projétil físico, sem acerto instantâneo. Some após 2,5 s ou ao esgotar os ricochetes.
- **Fogo amigo:** não existe em times. O próprio tiro pode ferir o autor após o primeiro ricochete.
- **Regeneração:** não há. A vida volta por power-up ou ao renascer.
- **Renascimento:** 3 s após a morte, no ponto mais distante dos inimigos. Há 2 s de proteção, que acaba ao atirar.
- **Assistência:** conta para quem causou dano nos 5 s antes da eliminação.
- **Autoeliminação:** subtrai 1 ponto do jogador, ou do time em partidas por times.

### Power-ups

Aparecem em pontos fixos do mapa e voltam 15 s após a coleta.

| Power-up | Efeito |
|---|---|
| Hotfix | Recupera 50 de vida |
| Overclock | Reduz o intervalo de tiro em 40% por 6 s |
| Firewall | Escudo que absorve 50 de dano por até 8 s |

### Modos

| | Todos contra todos | Times |
|---|---|---|
| Jogadores, com bots | 2 a 12 | 2 a 12, em dois times |
| Meta de pontos | 20 | 40 |
| Duração | 5 min | 5 min |

A partida acaba na meta ou no tempo. Empate no tempo inicia uma prorrogação de até 60 s, em que o próximo ponto que desempatar vence. Se o empate persistir, o resultado é empate.

### Mapa: Datacenter

Arena simétrica de 80 × 56 u, com racks de servidor como paredes, caixas destrutíveis com 60 de vida, 12 pontos de renascimento e 5 de power-up. As caixas voltam após 25 s se o espaço estiver livre. O mapa é um arquivo de dados, para que a etapa 2 adicione outros sem mudar a simulação.

### Bots

Os bots usam a mesma entrada dos jogadores e não recebem vantagem de vida ou dano. Só enxergam alvos sem parede no caminho.

| Dificuldade | Reação | Erro de mira | Comportamento |
|---|---|---|---|
| Estagiário | 600 ms | ±14° | Persegue e atira |
| Pleno | 350 ms | ±7° | Antecipa o alvo e busca power-ups |
| Sênior | 200 ms | ±3° | Também desvia de tiros, recua com pouca vida e usa a habilidade |

A navegação usa A* sobre a grade do mapa.

## Fluxo de telas

1. **Título:** arena 3D ao fundo, música e "Pressione qualquer tecla". Esse gesto também libera o áudio do navegador.
2. **Menu:** Jogo rápido, Criar sala, Entrar com código, Treino, Robocode Clássico e Opções.
3. **Garagem:** tanque em 3D girando, com classe, cor e nick salvos no `localStorage`.
4. **Sala:** jogadores, times, pronto, link para copiar e configurações do dono (modo, bots, dificuldade, sala pública).
5. **Partida:** contagem de 3 s, combate, tela de eliminação e placar.
6. **Resultado:** pódio 3D, estatísticas, destaque da partida e volta para a mesma sala.

**Jogo rápido** entra na sala pública com mais humanos e vaga disponível. Se não houver, cria uma com bots e inicia. **Treino** cria uma sala privada com bots e inicia.

Todos os menus funcionam com teclado, mouse e controle. A interface é em português.

### HUD

Vida, escudo, recargas de dash e habilidade, tempo, pontos, feed de eliminações, minimapa, indicador de dano direcional e latência.

### Visual e áudio

- Low-poly neon, com modelos gerados por código, bloom, sombras, partículas, marcas no chão e tremor de câmera.
- Efeitos e música sintetizados com WebAudio. Nenhum asset externo e nenhuma dependência de CDN: o jogo funciona em rede sem internet.
- As classes têm silhuetas distintas. Times usam cor e também forma do marcador, para não depender só de cor.

### Opções

Qualidade (baixa, média, alta), volumes geral, de música e de efeitos, tremor de câmera, redução de clarões, tela cheia e exibição de FPS.

## Arquitetura

```
navegador ──▶ gateway (Caddy, :7610) ──┬──▶ game    (Bun, :7620, interno)
                                       └──▶ classic (imagem atual, :7610, interno)
```

São três containers. O `classic` executa código de terceiros. Mantê-lo separado do `game` impede que uma falha ou consumo excessivo dos bots derrube as partidas novas.

### Rotas

O `game` recebe `/`, `/g/:code`, `/assets/*`, `/api/game/*` e `/ws/game`. Todo o resto vai para o `classic`, que mantém `/lab`, `/viewer/`, `/r/:code`, `/scale`, `/api/*`, `/client/*` e `/tr`.

O lobby atual ganha a rota `/classic`, igual à sua página inicial, e seus links internos para `/` passam a apontar para ela. Sua rota `/` permanece, porque o deploy do Railway usa só essa imagem. Esse deploy continua servindo apenas o Clássico na etapa 1.

### Módulos

Tudo fica em `apps/game`, em TypeScript.

| Módulo | Responsabilidade | Depende de |
|---|---|---|
| `shared/sim` | Simulação pura: `step(state, inputs, dt)`. Sem DOM, rede ou relógio | `shared/content` |
| `shared/content` | Classes, mapas, modos e balanceamento, só dados | — |
| `shared/protocol` | Tipos, validação e serialização das mensagens | — |
| `server/bots` | Converte o estado visível em entrada de jogador | `sim`, `content` |
| `server/room` | Ciclo da sala, jogadores, bots, reconexão | `sim`, `bots`, `protocol` |
| `server/index` | HTTP, WebSocket, arquivos estáticos, saúde | `room`, `protocol` |
| `client/net` | Conexão, predição, reconciliação, interpolação | `sim`, `protocol` |
| `client/render` | Cena Three.js, efeitos, câmera | `content` |
| `client/audio` | Som sintetizado | — |
| `client/input` | Teclado, mouse e controle para uma entrada única | — |
| `client/ui` | Telas e HUD em DOM | `content` |

O cliente é empacotado com Vite. Three.js é a única dependência de execução do cliente.

### Rede

- O servidor simula a 60 Hz e envia snapshots a 30 Hz. O cliente envia entradas a 60 Hz, numeradas e agrupadas em pares.
- O cliente prevê o próprio tanque com o mesmo `shared/sim`. Ao receber um snapshot, reaplica as entradas ainda não confirmadas e suaviza a diferença.
- Os outros tanques e os projéteis são interpolados com 100 ms de atraso. O disparo local mostra clarão e som imediatos, e o projétil aparece com o snapshot.
- Mensagens são JSON com arrays compactos e números quantizados. O módulo de protocolo isola o formato, caso seja preciso migrar para binário.
- Eventos como eliminação, coleta e explosão vão em lista própria, numerada, para que efeitos não se repitam nem se percam.

### Ciclo da sala

`sala → contagem → partida → resultado → sala`

- Códigos têm 5 caracteres, sem símbolos ambíguos como 0/O e 1/I.
- Quem entra durante a partida substitui um bot ou ocupa uma vaga livre.
- Se o dono sai, o humano mais antigo assume.
- Uma sala sem humanos conectados é removida após 60 s.
- Limites configuráveis: 12 jogadores por sala, 40 conexões e 20 salas.

## Falhas e segurança

| Situação | Comportamento |
|---|---|
| Queda de conexão | O tanque fica parado por 5 s e um bot assume. O jogador tem 30 s para voltar com seu token e recuperar o placar. O cliente tenta reconectar sozinho |
| Servidor reiniciado | O cliente avisa que a partida terminou e volta ao menu |
| Sala cheia ou inexistente | Mensagem clara, com opção de Jogo rápido |
| Mensagem inválida | É descartada. Após 20 em 10 s, a conexão é encerrada |
| Excesso de mensagens | Limite de 90 por segundo por conexão |
| Cliente lento | Snapshots são descartados quando a fila de envio passa de 256 KB |
| Aba em segundo plano | A entrada é zerada e o estado é ressincronizado na volta |
| Navegador sem WebGL2 | Tela explicando o requisito |
| Erro em uma sala | Só aquela sala é encerrada, e o erro vai para o log |

O cliente envia somente intenções. Movimento, tiros, dano e placar são decididos no servidor. Nicks têm de 2 a 16 caracteres e são exibidos como texto, nunca como HTML. A origem do WebSocket é validada.

Não há autenticação nesta etapa: quem alcança a porta pode jogar. Convém deixar o serviço na rede interna, VPN ou atrás do proxy do time. O Clássico segue executando código enviado por usuários, então ele não deve ser exposto à internet aberta. O isolamento desse código fica para a etapa 4.

## Operação

- `docker-compose.yml` com `gateway`, `game` e `classic`, cada um com verificação de saúde, reinício automático e limite de memória. Só o gateway publica porta.
- O `game` roda como usuário não-root, com sistema de arquivos somente leitura.
- `GET /api/game/health` informa versão, salas, conexões e duração média do tick.
- Logs em JSON no stdout.
- Ao receber `SIGTERM`, o servidor avisa os clientes e encerra em até 5 s.
- `ARENA_DOMAIN`, opcional, ativa HTTPS automático no Caddy. Sem ela, o serviço usa HTTP na porta 7610.
- `docs/DEPLOY.md` e `README.md` são atualizados.

## Testes

| Nível | Cobertura |
|---|---|
| Unidade | Colisão, ricochete, dano, habilidades, power-ups, vitória, prorrogação e validação do protocolo |
| Simulação | Mesma semente e entradas geram o mesmo estado. Partidas só com bots, em todos os níveis, terminam sem erro nem tanque preso em parede |
| Integração | Clientes WebSocket reais: entrar, jogar, cair, reconectar, trocar de dono e sala cheia |
| Rede | Predição converge com 100 ms de latência, 20 ms de variação e 2% de mensagens atrasadas em 200 ms |
| E2E | Playwright com dois navegadores, da sala ao resultado. Os testes atuais passam a usar `/classic` |
| Carga | 40 clientes em 4 salas por 5 min, com p99 do tick abaixo de 8 ms |

Uma opção de teste permite encurtar a duração da partida.

A meta visual é 60 FPS em 1080p, qualidade média, em notebook com GPU integrada. O ambiente de desenvolvimento não tem GPU, então essa meta precisa ser conferida numa máquina do time antes de a etapa ser dada como concluída.
