# arthurmpbby.github.io

Meu portfólio, em [arthurmpbby.github.io](https://arthurmpbby.github.io/).

Milhares de fios em 3D formam um olho. Ao rolar a página você entra pela pupila, e os mesmos fios se rearranjam na forma de cada projeto.

## O que tem na página

| Projeto | Situação |
| --- | --- |
| [YAHCW](https://github.com/arthurMPBBY/YAHCW) | Programa para Windows, publicado. A página tem uma demonstração simulada. |
| Livro de ofertas | Protótipo que roda na página, com mercado simulado. |
| Mil futuros | Protótipo que roda na página. Não é recomendação de investimento. |

## Rodar

Precisa do Node 24 ou mais novo.

```sh
npm install
npm run dev
```

| Comando | O que faz |
| --- | --- |
| `npm test` | Testa o livro de ofertas, a simulação e o detector de cantos |
| `npm run check` | Verifica os tipos |
| `npm run build` | Gera o site em `dist/` |

## Onde fica cada coisa

- `src/lib`: a lógica dos projetos, sem depender da página. É a parte testada.
- `src/scripts/scene.ts`: câmera, luz, pupila e rolagem.
- `src/scripts/threads.glsl.ts`: a forma e a cor dos fios, na placa de vídeo.
- `src/scripts`: o resto liga cada demonstração à sua lógica.
- `src/components`: o HTML das demonstrações.

## Decisões

- A cena para quando a aba fica oculta e quando uma demonstração cobre a tela.
- O limite é de 75 quadros por segundo. Se a máquina não acompanha, a resolução cai e depois a quantidade de fios.
- Sem WebGL, a página usa um fundo estático e continua inteira.
- Quem pede menos movimento no sistema recebe a cena parada. Também há um botão para isso.

## Publicação

Todo push na `main` passa pelos testes e é publicado pelo GitHub Actions. Em Settings > Pages, a origem precisa ser "GitHub Actions".
