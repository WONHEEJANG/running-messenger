// 편지 상황·감정 한 줄 템플릿 — 누르면 제목과 본문이 채워진다.
// 제목은 40자, 본문은 300자 제한 안에서 고른 문구만 쓴다.
export const LETTER_TEMPLATES = [
  {
    id: "birthday",
    label: "생일",
    title: "생일 축하해",
    body: "생일 축하해! 오늘 하루가 너에게 가장 반짝이는 날이었으면 좋겠어. 늘 고맙고 사랑해.",
  },
  {
    id: "thanks",
    label: "고마워",
    title: "항상 고마워",
    body: "말로는 잘 못 했는데, 늘 곁에 있어줘서 정말 고마워. 오늘도 좋은 하루 보내.",
  },
  {
    id: "miss",
    label: "보고 싶어",
    title: "보고 싶어서",
    body: "특별한 이유는 없는데 네 얼굴이 보고 싶어졌어. 조금만 더 기다려줘, 곧 만나자.",
  },
  {
    id: "cheer",
    label: "응원해",
    title: "힘내!",
    body: "잘하고 있어. 결과보다 네가 애쓴 마음이 더 멋져. 조금만 더 힘내자, 내가 응원할게.",
  },
  {
    id: "congrats",
    label: "축하해",
    title: "축하해!",
    body: "진심으로 축하해! 네가 해낸 만큼 크게 빛날 거야. 앞으로도 늘 응원할게.",
  },
  {
    id: "sorry",
    label: "미안해",
    title: "미안해",
    body: "그때는 내가 생각이 짧았어. 서운하게 해서 정말 미안해. 마음 풀어줘서 고마워.",
  },
  {
    id: "day",
    label: "오늘 하루",
    title: "오늘 하루 어땠어?",
    body: "바쁜 하루 보냈지? 밥은 챙겨 먹었어? 오늘 하루도 수고했어.",
  },
];

export function templateById(id) {
  return LETTER_TEMPLATES.find((item) => item.id === id) || null;
}
