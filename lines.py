import json
world = json.load(open("world.json", encoding="utf-8"))
PLACES = sorted(world["places"])
from content import blocks, missions
treasures = ["Golden Acorn", "River Pearl", "Moon Stone", "Star Shell", "Rainbow Feather", "Crystal Leaf", "Sun Coin", "Cloud Gem", "Ruby Berry", "Silver Key"]
L = {
 "intro": "Welcome to Groo! I'm Juniper, your trail guide. As we drive, we will find treasures. Every treasure comes with a question. Say your answer out loud. Here we go!",
 "found1": "Treasure ahead! Here is your question.",
 "found2": "Ooh, I see a treasure! Listen carefully.",
 "heard1": "Good thinking! The answer is.",
 "heard2": "I heard you! Let's see. The answer is.",
 "time1": "Let's find out! The answer is.",
 "time2": "Here comes the answer!",
 "mile": "Wow, five treasures! You are a super explorer.",
 "calm": "That was a smooth, calm ride. A calm driving star for the driver!",
 "kind": "That was kind! You earned a kindness heart.",
 "kindlater": "That's okay. We can try again later.",
}
Q, count = [], {"e": 0, "b": 0}
for i, b in enumerate(blocks("trivia.txt")):
    tier = {"little": "e", "big": "b"}.get(b.get("ages", "").lower())
    if not tier or not all(b.get(k) for k in ("ask", "answer", "say")):
        raise SystemExit(f"trivia.txt: question {i+1} needs ages (little or big), ask, answer and say")
    place = b.get("place", "").lower()
    if place and place not in PLACES:
        raise SystemExit(f"trivia.txt: question {i+1} has place '{place}'. Use one of: {', '.join(PLACES)}")
    count[tier] += 1
    qid = f"{tier}{count[tier]}"
    L[qid + "q"] = b["ask"]; L[qid + "a"] = b["say"]
    q = {"id": qid, "tier": tier, "q": b["ask"], "a": b["answer"], "s": b["say"]}
    if place:
        q["place"] = place
    Q.append(q)
M = missions()
for i, m in enumerate(M):
    L[f"k{i+1}"] = "Kindness mission! " + m
for p, info in world["places"].items():
    L[f"p_{p}"] = info["say"]
for i, t in enumerate(treasures):
    L[f"t{i+1}"] = f"You found the {t}!"
# Ask Groo: fixed answers to the starter questions, tapped only while parked.
ICONS = {"sky", "bridge", "water", "road", "joke", "river", "look", "moon", "tree"}
A = []
for i, b in enumerate(blocks("ask.txt")):
    if not b.get("id", "").isalpha() or b.get("icon") not in ICONS or not b.get("ask"):
        raise SystemExit(f"ask.txt: question {i+1} needs id (letters only), icon ({', '.join(sorted(ICONS))}) and ask")
    says = [b[k] for k in ("say", "say2", "say3", "say4") if b.get(k)]
    if b["icon"] not in ("road", "look") and not says:
        raise SystemExit(f"ask.txt: question {i+1} needs a say line")
    for j, t in enumerate(says):
        L[f"ask_{b['id']}{j+1}"] = t
    A.append({"id": b["id"], "icon": b["icon"], "ask": b["ask"], "says": says})
# How far this trip has gone, rounded, as whole sentences so they sound natural.
FAR = list(range(1, 21)) + list(range(25, 101, 5))
L["far_0"] = "We have only just started! We have gone less than one mile so far."
for n in FAR:
    L[f"far_{n}"] = f"We have driven about {n} mile{'s' if n > 1 else ''} so far. What great explorers!"
L["far_more"] = "We have driven more than one hundred miles! What a big adventure."
# I spy: said when the car drives past a kind of place. Three to take turns, so it never sounds the same twice in a row.
SPY = {
 "bridge": ["Look out the window! We are going over a bridge. You spotted a bridge!",
            "Whee, a bridge! Can you see what is underneath us? Bridge spotted!",
            "We are crossing a bridge! Bridges help us get over rivers and roads. Spotted!"],
 "river": ["I spy a river! Rivers are always moving, flowing down to the sea. River spotted!",
           "Can you see some water? There is a river close by. You spotted a river!",
           "A river! I wonder if there are fish swimming in it right now. Spotted!"],
 "lake": ["I spy a lake! Lakes are big pools of still water. Lake spotted!",
          "Look, there is a lake near us! Ducks love lakes. You spotted a lake!",
          "Can you see the lake? I wonder who lives in the water. Spotted!"],
 "forest": ["We are passing the woods! Lots and lots of trees. Woods spotted!",
            "I spy trees, trees, and more trees! Owls and squirrels live in the woods. Spotted!",
            "Look at all those trees! Can you see a tall one? You spotted the woods!"],
 "park": ["I spy a park! Parks are for playing and picnics. Park spotted!",
          "There is a park near us! What would you play there? You spotted a park!",
          "A park! I can almost hear the swings. Spotted!"],
 "farm": ["I spy farm land! Farmers grow food in fields like these. Farm spotted!",
          "We are passing a farm! Maybe there are cows or sheep nearby. Spotted!",
          "Look at the big fields! That's a farm. You spotted a farm!"],
 "town": ["Here comes a town! Lots of people live here. Town spotted!",
          "We are driving into a town! Can you see houses and shops? You spotted a town!",
          "I spy a town! Every town has its own name. Spotted!"],
}
for k, says in SPY.items():
    for i, s in enumerate(says):
        L[f"spy_{k}{i+1}"] = s
L["spy_ten"] = "Ten more things spotted! You have super sharp eyes."
# "What's around us?" in Ask Groo: the kind of place near the car, worked out on this device from the map.
NEAR = {
 "bridge": "We are on a bridge right now! Bridges carry roads over rivers, valleys and other roads.",
 "river": "There is a river near us! Rivers carry rain water a long, long way, all the way to the sea.",
 "lake": "There is a lake close by! Lakes are home to fish, frogs, ducks and lots of water plants.",
 "forest": "We are near the woods! Woods are full of trees, and animals like squirrels, deer and owls.",
 "park": "There is a park close by! Parks have trees and grass, and lots of room to run and play.",
 "farm": "We are near farm land! Farmers grow food here, like corn and wheat, and some keep cows and sheep.",
 "town": "We are in a town! Towns have homes, shops and schools, and lots of people live and work here.",
 "none": "Hmm, I can't see much on my map right here. Let's look out the window together! What can you see?",
}
for k, s in NEAR.items():
    L[f"near_{k}"] = s
# Places with icons (places.json): the fact behind "Hear Juniper tell it", and the line said when the car drives past one.
PL = json.load(open("places.json", encoding="utf-8"))
for t in PL["types"]:
    if not t.get("id", "").replace("_", "").isalpha() or not t.get("fact") or not t.get("spot") or not t.get("icon") or not t.get("match"):
        raise SystemExit(f"places.json: type {t.get('id')!r} needs id, icon, match, fact and spot")
    L[f"poi_{t['id']}_fact"] = t["fact"]
    L[f"poi_{t['id']}_spot"] = t["spot"]
json.dump({"near": NEAR, "lines": L, "questions": Q, "treasures": treasures, "missions": M, "ask": A, "far": FAR}, open("data.json", "w"))
print(len(L), "lines", len(Q), "questions", len(M), "missions", len(A), "ask")
