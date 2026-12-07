import json
def blocks(path):
    out, cur = [], {}
    for ln in open(path, encoding="utf-8"):
        ln = ln.strip()
        if ln.startswith("#"):
            continue
        if not ln:
            if cur:
                out.append(cur); cur = {}
            continue
        k, _, v = ln.partition(":")
        cur[k.strip().lower()] = v.strip()
    if cur:
        out.append(cur)
    return out
treasures = ["Golden Acorn", "River Pearl", "Moon Stone", "Star Shell", "Rainbow Feather", "Crystal Leaf", "Sun Coin", "Cloud Gem", "Ruby Berry", "Silver Key"]
L = {
 "intro": "Welcome to Treasure Road! I'm Juniper, your trail guide. As we drive, we will find treasures. Every treasure comes with a question. Say your answer out loud. Here we go!",
 "found1": "Treasure ahead! Here is your question.",
 "found2": "Ooh, I see a treasure! Listen carefully.",
 "heard1": "Good thinking! The answer is.",
 "heard2": "I heard you! Let's see. The answer is.",
 "time1": "Time's up! The answer is.",
 "time2": "Here comes the answer.",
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
    count[tier] += 1
    qid = f"{tier}{count[tier]}"
    L[qid + "q"] = b["ask"]; L[qid + "a"] = b["say"]
    Q.append({"id": qid, "tier": tier, "q": b["ask"], "a": b["answer"]})
M = [ln.strip() for ln in open("kindness.txt", encoding="utf-8") if ln.strip() and not ln.startswith("#")]
for i, m in enumerate(M):
    L[f"k{i+1}"] = "Kindness mission! " + m
for i, t in enumerate(treasures):
    L[f"t{i+1}"] = f"You found the {t}!"
json.dump({"lines": L, "questions": Q, "treasures": treasures, "missions": M}, open("data.json", "w"))
print(len(L), "lines", len(Q), "questions", len(M), "missions")
