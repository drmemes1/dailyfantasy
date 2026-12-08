# Groo cards: draft for review

> **Now in the game as content:** `content/collectibles.json` (step F4a, behind the `collection` flag), with the AI reviewer's fixes of 2026-12-08. Edit the cards there; this draft is kept for the record.

30 cards: 15 Wildlife, 8 Fossils, 7 Landmarks.
For each card: rarity, where it appears, the fact Juniper tells, and the question used on a repeat find.
Strike out or rewrite anything you don't like; I'll make the data file match.

Place types: **woods** (woods and parks), **water** (water and bridges), **town** (towns and cities), **farmland**, **coast**, and **any**. *Night* comes from the clock.

## Wildlife (15)

| # | Card | Rarity | Appears | Fact Juniper tells | Repeat-find question → answer | Mystery sound (placeholder, said by Juniper) |
|---|---|---|---|---|---|---|
| 1 | Robin | Common | town, woods | Robins hop across the grass, looking for worms to eat. | What do robins love to eat? → Worms | Cheer-up, cheerily! |
| 2 | Grey squirrel | Common | woods, town | A squirrel's fluffy tail helps it balance, and keeps it warm like a blanket. | What does a squirrel use like a blanket? → Its tail | — |
| 3 | Duck | Common | water | Ducks spread a special oil on their feathers, so water rolls right off. | What sound does a duck make? → Quack | Quack, quack! |
| 4 | Cow | Common | farmland | A cow's tummy has four parts, to help it eat lots of grass. | What do cows love to eat? → Grass | Moooo! |
| 5 | Sheep | Common | farmland | A sheep's woolly coat keeps growing, so farmers give it a haircut called shearing. | What is a sheep's soft coat called? → Wool | Baa, baa! |
| 6 | Horse | Common | farmland | Horses can take a little nap standing up. | What is a baby horse called? → A foal | Neigh! |
| 7 | Rooster | Common | farmland | A rooster crows loudly to tell everyone, this is my home! | What sound does a rooster make? → Cock-a-doodle-doo | Cock-a-doodle-doo! |
| 8 | Frog | Common | water, woods | Many frogs catch bugs with a long, sticky tongue. | What does a frog use to catch bugs? → Its sticky tongue | Ribbit, ribbit! |
| 9 | Seagull | Common | coast, water | Gulls have a special part near their eyes that takes salt out, so they can drink sea water. | Where do seagulls love to live? → By the sea | Kee-ow, kee-ow! |
| 10 | Seal | Uncommon | coast | Seals can hold their breath and swim under water for a long time. | Do seals live on land, in the sea, or both? → Both | Arf, arf! |
| 11 | Beaver | Uncommon | water, woods | A beaver's front teeth never stop growing, so it gnaws on wood to keep them short. | What does a beaver build across a river? → A dam | — |
| 12 | Woodpecker | Uncommon | woods | A woodpecker drums on trees with its beak to find bugs and to talk to other woodpeckers. | What does a woodpecker tap with? → Its beak | Tap tap tap tap! |
| 13 | Deer | Uncommon | woods, farmland | A baby deer is called a fawn, and its white spots help it hide. | What is a baby deer called? → A fawn | — |
| 14 | Owl | Rare | any, at night | Owls can turn their heads very far, to look behind them. | When do most owls come out? → At night | Hoo, hoo! |
| 15 | Bat | Rare | any, at night | Bats find their way in the dark by listening to the echoes of their tiny squeaks. | Can bats fly? → Yes | — |

## Fossils (8)

Fossil finds can happen anywhere, but more often by the coast and on farmland, where cliffs and fields uncover old rocks.

| # | Card | Rarity | Fact Juniper tells | Question → answer |
|---|---|---|---|---|
| 16 | Triceratops | Common | Triceratops had three horns on its face and a big bony frill around its neck. | How many horns did Triceratops have? → Three |
| 17 | Stegosaurus | Common | Stegosaurus had big plates along its back and sharp spikes on its tail. | What did Stegosaurus have on its tail? → Spikes |
| 18 | Ammonite | Common | An ammonite was a sea animal with a curly shell, a cousin of the octopus. | What shape is an ammonite's shell? → A spiral |
| 19 | Tyrannosaurus rex | Uncommon | Tyrannosaurus rex had about sixty teeth, and some were as long as a banana. | Was T. rex big or tiny? → Big |
| 20 | Brachiosaurus | Uncommon | Brachiosaurus had a very long neck to reach leaves at the tops of trees. | What did Brachiosaurus eat? → Leaves |
| 21 | Trilobite | Uncommon | Trilobites lived in the sea long before the dinosaurs, and some could roll up into a ball. | Where did trilobites live? → In the sea |
| 22 | Woolly mammoth | Rare | Woolly mammoths were furry cousins of elephants, with long curly tusks. | Which animal today is a cousin of the mammoth? → The elephant |
| 23 | Pteranodon | Rare | Pteranodon soared over the sea on wings made of skin. It was a flying reptile, not a bird. | Could Pteranodon fly? → Yes |

## Landmarks (7)

Landmark cards come from a treasure chest that sits at that kind of place, found in the map data.

| # | Card | Rarity | Found when the chest is… | Fact Juniper tells | Question → answer |
|---|---|---|---|---|---|
| 24 | Bridge | Common | on a bridge | Some bridges hang from strong cables held up by tall towers. | What do bridges help us cross? → Water, roads or train tracks |
| 25 | Train line | Common | by a railway | A long freight train can be more than a mile long! | What does a train run on? → Tracks |
| 26 | Lookout point | Common | near a viewpoint | People build lookout points up high, so everyone can see a long, long way. | Do you see far from a lookout point? → Yes |
| 27 | Tunnel | Uncommon | in a tunnel | Some tunnels go right under rivers, and even under the sea. | Does a tunnel go over or under things? → Under |
| 28 | Mountain peak | Uncommon | near a mountain peak | The top of a mountain is called the peak, and it is often colder up there. | What is the top of a mountain called? → The peak |
| 29 | Sea cliff | Uncommon | near a cliff by the coast | Waves slowly wear away sea cliffs, and sometimes that uncovers fossils. | What wears away a sea cliff? → The waves |
| 30 | Castle | Rare | near a castle | Castles were built with thick stone walls to keep the people inside safe. | What were castle walls made of? → Stone |

## How rarity is earned (no random odds)

- **Common:** can turn up whenever its encounter happens in one of its place types.
- **Uncommon:** the same, once the child has found 3 cards in that category, so each section of the book fills from easy to harder.
- **Rare:** needs a named condition:
  - Owl and Bat: a night drive.
  - Woolly mammoth: all the common fossils found.
  - Pteranodon: 5 fossils found.
  - Castle: actually passing a castle.

## Hints on grey cards

Hints say where a card *lives*, never where to go: "Lives near farms", "Comes out at night". They never say "drive to…". I've rewritten the mockup's "Hint: drive by the coast" for this reason.
