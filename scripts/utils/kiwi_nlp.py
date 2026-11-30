import json
import sys

from kiwipiepy import Kiwi, Match


NOUN_TAGS = {"NNG", "NNP"}
SYMBOL_TAGS = {"SL", "SN"}
ALLOWED_TAGS = NOUN_TAGS | {"SL"}
# 영문·숫자 사이를 잇는 기호(GPT-5, R&D)와 뒤에 붙는 기호(C++, C#).
INNER_CONNECTORS = {"-", "&", "+"}
TRAILING_CONNECTORS = {"+", "++", "#"}
ORDINAL_BOUND_NOUNS = {"차"}


def is_adjacent(left, right):
    return left.start + left.len == right.start


def continues_run(tokens, index, run):
    """index 토큰이 run 뒤에 공백 없이 이어져 한 단어를 이루는지 본다."""
    token = tokens[index]
    if not run or not is_adjacent(run[-1], token):
        return False
    following = tokens[index + 1] if index + 1 < len(tokens) else None
    following_adjacent = following is not None and is_adjacent(token, following)
    has_symbol = any(item.tag in SYMBOL_TAGS for item in run)
    has_noun = any(item.tag in NOUN_TAGS for item in run)

    if token.tag in SYMBOL_TAGS:
        return True
    # C++ 같은 후행 기호 뒤에는 한글을 잇지 않는다 (C++개발자 → C++, 개발자).
    if run[-1].tag not in SYMBOL_TAGS and run[-1].tag not in NOUN_TAGS and run[-1].tag != "NNB":
        return False
    if token.tag in NOUN_TAGS:
        # 앞쪽 명사는 얼마든지 잇는다(최신아이폰17). 뒤쪽 명사는 숫자로 시작하는 복합어(3D프린터)나
        # 고유명사(SK스퀘어)일 때 하나만 잇는다. 아이폰17출시, RTX5090출시, R&D투자는
        # 뒤 단어를 분리해 불용어 필터가 그대로 작동하게 한다.
        if not has_symbol:
            return True
        return not has_noun and (run[0].tag == "SN" or token.tag == "NNP")
    # 2차전지의 "차"만 잇는다. 1분기·7시간 같은 단위는 잇지 않는다.
    if token.tag == "NNB":
        return (
            token.form in ORDINAL_BOUND_NOUNS
            and run[-1].tag == "SN"
            and following_adjacent
            and following.tag in NOUN_TAGS
        )
    if run[-1].tag not in SYMBOL_TAGS:
        return False
    next_is_symbol = following_adjacent and following.tag in SYMBOL_TAGS
    if token.form in INNER_CONNECTORS and next_is_symbol:
        return True
    # C++ 뒤에는 조사·한글이 와도, 버전 숫자가 이어져도(C++17) 기호까지 유지한다.
    return token.form in TRAILING_CONNECTORS


def extract_terms(tokens, text):
    """Kiwi가 쪼갠 모델명·복합어(아이폰17, 9800X3D, 3D프린터)를 원문 위치 기준으로 합친다."""
    terms = []
    index = 0
    while index < len(tokens):
        token = tokens[index]
        if token.tag not in NOUN_TAGS and token.tag not in SYMBOL_TAGS:
            index += 1
            continue

        run = [token]
        index += 1
        while index < len(tokens) and continues_run(tokens, index, run):
            run.append(tokens[index])
            index += 1

        # 순수 한글 명사열은 Kiwi의 분해를 그대로 쓰고, 영문·숫자가 섞인 경우만 합친다.
        if len(run) > 1 and any(item.tag in SYMBOL_TAGS for item in run):
            terms.append(text[run[0].start:run[-1].start + run[-1].len])
            continue
        for item in run:
            if item.tag in ALLOWED_TAGS and len(item.form.strip()) >= 2:
                terms.append(item.form.strip())
    return terms


def main():
    payload = json.loads(sys.stdin.buffer.read().decode("utf-8"))
    texts = payload.get("texts") or []
    dictionary = payload.get("dictionary") or []

    kiwi = Kiwi()
    for word in dictionary:
        if isinstance(word, str) and len(word.strip()) >= 2:
            try:
                kiwi.add_user_word(word.strip(), "NNP")
            except Exception as err:
                print(f"add_user_word failed: {word}: {err}", file=sys.stderr)

    # 해시태그 판정을 끈다. 켜 두면 "C#은"의 "#은"과 "#맛집"의 "맛집"을 통째로 잃는다.
    match_options = Match.ALL & ~Match.HASHTAG
    documents = [
        extract_terms(kiwi.tokenize(text, match_options=match_options), text)
        for text in texts
    ]

    output = json.dumps({"documents": documents}, ensure_ascii=False)
    sys.stdout.buffer.write(output.encode("utf-8"))


if __name__ == "__main__":
    main()
