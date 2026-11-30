/**
 * 사이트가 인코딩을 조용히 바꿔도 제목이 깨지지 않도록 UTF-8을 먼저 엄격하게 시도하고,
 * 올바른 UTF-8이 아닐 때만 EUC-KR로 읽는다.
 */
function decodeKoreanHtml(buffer) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer);
  } catch {
    return new TextDecoder('euc-kr').decode(buffer);
  }
}

module.exports = { decodeKoreanHtml };
