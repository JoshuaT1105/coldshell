# Coldshell

**Design a roof paint from waste eggshell that could stay colder than the air in full sun.**

Coldshell is a materials lab that runs in your browser. Pick a filler, its grain size and the coat thickness, and it works out how the paint scatters sunlight, how much heat it sends to space, how cold the roof gets, and what the paint costs the climate to make. The physics runs live, in Rust compiled to WebAssembly, on real optical, sky and weather data.

**[Open the lab](https://joshuat1105.github.io/coldshell/)**

It is a simulation. No paint was made or tested, and every figure for our recipe is a prediction.

![The first screen of Coldshell: a roof under a blue sky, painted white, with traced sunlight bouncing off its tiles](docs/img/light.jpg)

## The idea

A surface gets colder than the air at noon if it does two things at once:

1. **Send sunlight back.** Calcite, the mineral in eggshell, absorbs almost no sunlight. Ground to grains about as wide as a wavelength of light, it scatters sunlight so strongly that nearly all of it leaves again.
2. **Glow in the sky's open window.** Between about 8 and 13 µm, dry air is nearly transparent, so heat given off there escapes to space.

Eggshell has been used this way before. [Wu et al. 2023](https://doi.org/10.1021/acsami.3c06296) made a porous eggshell film that reflected 96% of sunlight, and [Song et al. 2025](https://doi.org/10.1002/adfm.202513897) reported 91% for a starch and eggshell coating (we have read only the abstract). Coldshell builds on that work with a design tool.

## What is new

- **Air pockets and crowded grains in one model.** Dry paint is full of tiny air pockets, and its grains sit close enough to affect each other's light. Coldshell counts both. On six coatings from one lab with measured air content, its scattering strength is off by 1.8 times on average. The model published with those measurements is off by 2.4, and the plain textbook one by 4.9. The curves were read off a preprint's figures.
- **From recipe to roof in one place.** As far as we could find, this is the first browser tool that goes from a waste-filler recipe to reflectance, roof temperature and material footprint, checked against published paint measurements.

## What it predicts

Summer noon, 30 °C air, clear sky, 20 mm of water vapour, 2 m/s wind, insulated roof, clean shell:

| | Eggshell paint, 400 µm | White paint, 400 µm | White paint, 200 µm |
|---|---|---|---|
| Roof against the air, in the model | 5.4 °C colder | 0.7 °C colder | about the same |

- A real barium sulfate cooling film ran about 3 °C warmer than this model at peak sun, so read the first figure as **2 to 5 °C colder**. That still assumes clean, white shell.
- The model is kind to white paint. In published outdoor tests, ordinary white paint ran 7 °C hotter than the air in Indiana and 21 °C hotter in Texas.
- The 60% recipe favours cooling and may scrub off more easily. At 50% filler the model still gives 4.8 °C colder.
- 400 µm is about five brushed coats. The model needs two to get below the air temperature, and three once that 3 °C is added.
- A 100 m² roof would use the shell of about **6,100 eggs**. Egg-processing plants threw away [about 2.3 million tonnes](https://pmc.ncbi.nlm.nih.gov/articles/PMC8291997/) of shell in 2018, enough for about 63 million such roofs.
- The search finds a two-coat eggshell paint that matches ordinary white paint with **88% less raw-material carbon** (86 to 94% across the figures we found). It is a thinner paint than the one above, with a little waste glass, and its roof stays close to air temperature. The five-coat paint saves about 72%. About three quarters of the saving comes from leaving out titanium dioxide, the rest from using less binder. Washing and very fine milling are not counted; they would have to lift eggshell from about 0.07 to 8.3 kg CO₂e per kg before white paint drew level. Mined limestone would do as well on carbon; shell uses up a waste.
- In Phoenix the paint could save up to 934 kWh a year against a dark roof and 77 against white paint. After a few years of dirt that falls to 637 and 47. If the paint ran as warm as that real film, the gain over white paint would shrink to about 12 kWh fresh and vanish with age. Against white paint, the main gain is carbon.
- It is not for everywhere. Against a dark roof it saves energy in 28 of the 45 cities and costs energy in 16, most of all in cool, sunny, high places such as Bogotá.

## The lab

One minute to spare? Open the lab and scroll into the paint, switch the trapped air off, then use the bar at the top to visit **Search** and **Proof**.

![Inside the paint: a ray of light bouncing between eggshell grains and pockets of air](docs/img/grains.jpg)

- **Into the paint**: a 3D roof that opens into layers as you scroll, then the coat cut open with light paths traced from the solver, then the grains. Take the air pockets out and watch the paint fail. A sheet shows the full spectrum of the sun, the roof and the gap in the sky.
- **Eggshell**: how many eggs one roof takes, how many coats it needs, and how white real shell has measured.
- **Search**: an evolutionary search (NSGA-II) for paints that cool well with little carbon or weight.
- **World**: the paint on every land cell of NASA's climate record, at its hottest hours or hour by hour, with a low case.
- **Cities**: a full year of weather in 45 cities, flat and then as a 3D landscape, fresh and aged, with winter losses and upkeep.
- **Colours**: the coolest a chosen roof colour could be when built on your paint, solved exactly.
- **Proof**: how the model does against published measurements, including where it fails.
- **Design your paint**: change the shell, the grains, the thickness, the air and the weather, and the whole page answers.

![The globe, coloured by how much colder than the air the roof would be](docs/img/world.jpg)

## How good is it?

| Check | Result |
|---|---|
| Eight published calcium carbonate and barium sulfate paints | typically off by 1.2 percentage points of sunlight reflected, worst 2.7 |
| Same paints, plain textbook model (no air, no correction factor) | typically off by 24 points (32 for our own model with only the air taken out) |
| Six coatings with measured air content | scattering off by 1.8 times on average |
| Outdoor tests | 5 of 6 temperatures in range, but the ranges are wide and the main estimates miss by about 3 °C. 2 of 6 cooling powers in range |

One of those temperatures is for a published eggshell film: the model puts it 4.0 °C below the air around midday, and [4.1 °C was measured](https://doi.org/10.1021/acsami.3c06296). Its measured reflectance was an input, and the same film's night temperature and heater tests did not fit.

The eight-paint comparison is a consistency check, not a blind test: the air content comes from a similar coating, and the middle setting for grain spacing was chosen after seeing that the two extremes bracket most of the data.

The biggest open question is how white our own recipe would be. An oyster-shell film reflected only 77%, and at that level the roof would run hotter than the air. At the 91% of the starch and eggshell coating it would run anywhere from about 1 °C colder than the air to 2 °C hotter. The full account is in [docs/VALIDATION.md](docs/VALIDATION.md).

## How it works

```
recipe -> grain scattering -> crowding + air pockets -> light through the coat -> heat balance -> cities, globe
          Lorenz-Mie          Percus-Yevick S(q),       adding-doubling,          LOWTRAN7 sky,
                              Bruggeman host            checked by Monte Carlo    NASA POWER weather
```

- `core/`: the solver, plain Rust with no dependencies, compiled to a 135 kB WebAssembly file
- `app/`: the interface, TypeScript, with three.js for 3D. Heavy work runs in web workers
- `data/`, `tools/`: source data, and the Python that builds and checks it
- `tools/validate/`: independent checks written against other codes and published results

## Run it

You need Node 22 or later. The compiled solver and data are included.

```bash
cd app && npm install && npm run dev
```

Tests, and a rebuild of the solver (Rust with the `wasm32-unknown-unknown` target):

```bash
cd core && cargo test --release && ./build.sh
```

```bash
cd app && npm test && npm run build
```

## What would come next

Measure the reflectance of our own recipe, at a known thickness and air content. It is the one number that decides whether the prediction holds, and the lab has a slider ready for it.

## Credits and disclosure

Data and library sources are listed in [CREDITS.md](CREDITS.md). AI tools were used throughout; [DISCLOSURE.md](DISCLOSURE.md) says how. The code is [MIT licensed](LICENSE).
