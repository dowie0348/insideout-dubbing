/* 자동 생성 파일 — data/script.json 과 같은 내용입니다. 대본을 고칠 때는 두 파일을 함께 고쳐 주세요. */
window.IO_SCRIPT = {
  "meta": {
    "title": "인사이드 아웃 — 모둠 성우 더빙",
    "subtitle": "초등 3학년 국어 · 모둠 성우 더빙",
    "duration": 87.0,
    "fps": 30,
    "sourceRange": "원본 0:50 ~ 2:17",
    "video": "video/insideout.mp4",
    "poster": "video/poster.jpg"
  },
  "characters": {
    "riley": {
      "name": "라일리",
      "color": "#FF5C8A",
      "soft": "#FFE7EF",
      "emoji": "👧",
      "desc": "3학년 여자아이"
    },
    "mom": {
      "name": "엄마",
      "color": "#0E9F8E",
      "soft": "#DFF6F2",
      "emoji": "👩",
      "desc": "엄마의 본부"
    },
    "dad": {
      "name": "아빠",
      "color": "#8A6A4F",
      "soft": "#F1E8DE",
      "emoji": "👨",
      "desc": "아빠의 본부"
    },
    "anger": {
      "name": "버럭이",
      "color": "#EF4444",
      "soft": "#FFE3E3",
      "emoji": "😡",
      "desc": "화남"
    },
    "disgust": {
      "name": "까칠이",
      "color": "#22C55E",
      "soft": "#E1F8E8",
      "emoji": "😒",
      "desc": "까칠함"
    },
    "fear": {
      "name": "소심이",
      "color": "#8B5CF6",
      "soft": "#EDE5FF",
      "emoji": "😨",
      "desc": "두려움"
    },
    "sadness": {
      "name": "슬픔이",
      "color": "#3B82F6",
      "soft": "#E1EDFF",
      "emoji": "😢",
      "desc": "슬픔"
    },
    "sfx": {
      "name": "효과음",
      "color": "#F97316",
      "soft": "#FFEAD6",
      "emoji": "🔊",
      "desc": "소리로 분위기 만들기"
    }
  },
  "roles": [
    {
      "id": "all",
      "label": "전체",
      "members": [],
      "color": "#6B6478"
    },
    {
      "id": "riley",
      "label": "라일리",
      "members": [
        "riley"
      ],
      "color": "#FF5C8A"
    },
    {
      "id": "mom-fear",
      "label": "엄마+소심이",
      "members": [
        "mom",
        "fear"
      ],
      "color": "#0E9F8E"
    },
    {
      "id": "dad-sadness",
      "label": "아빠+슬픔이",
      "members": [
        "dad",
        "sadness"
      ],
      "color": "#3B82F6"
    },
    {
      "id": "disgust",
      "label": "까칠이",
      "members": [
        "disgust"
      ],
      "color": "#22C55E"
    },
    {
      "id": "anger",
      "label": "버럭이",
      "members": [
        "anger"
      ],
      "color": "#EF4444"
    },
    {
      "id": "sfx",
      "label": "효과음",
      "members": [
        "sfx"
      ],
      "color": "#F97316"
    }
  ],
  "scenes": [
    {
      "id": 1,
      "title": "저녁 식탁과 라일리의 본부",
      "start": 0.0,
      "end": 15.0
    },
    {
      "id": 2,
      "title": "엄마의 머릿속 본부",
      "start": 15.0,
      "end": 31.0
    },
    {
      "id": 3,
      "title": "아빠의 머릿속 본부",
      "start": 31.0,
      "end": 52.0
    },
    {
      "id": 4,
      "title": "다시 식탁 — 라일리의 폭발",
      "start": 52.0,
      "end": 87.0
    }
  ],
  "lines": [
    {
      "id": 1,
      "scene": 1,
      "speaker": "mom",
      "start": 0.5,
      "end": 3.5,
      "direction": "조심스레",
      "text": "그래, 학교에서 첫날은 어땠니?",
      "example": false,
      "editableNote": false
    },
    {
      "id": 2,
      "scene": 1,
      "speaker": "anger",
      "start": 3.8,
      "end": 5.2,
      "direction": "눈치를 채며",
      "text": "우리를 떠보는 거야.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 3,
      "scene": 1,
      "speaker": "disgust",
      "start": 5.2,
      "end": 7.2,
      "direction": "한숨 쉬며",
      "text": "난 못 해. 이번엔 네가 기쁨이 해.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 4,
      "scene": 1,
      "speaker": "fear",
      "start": 7.2,
      "end": 9.0,
      "direction": "당황해서",
      "text": "뭐? 어… 알았어.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 5,
      "scene": 1,
      "speaker": "riley",
      "start": 9.0,
      "end": 11.8,
      "direction": "",
      "text": "음… 그냥 괜찮았어요. 모르겠어요.",
      "example": false,
      "editableNote": true
    },
    {
      "id": 6,
      "scene": 1,
      "speaker": "disgust",
      "start": 11.8,
      "end": 15.0,
      "direction": "비꼬며",
      "text": "아주 자연스럽네. 기쁨이랑 진짜 똑같았어.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 7,
      "scene": 2,
      "speaker": "anger",
      "start": 15.3,
      "end": 17.5,
      "direction": "단호하게",
      "text": "확실히 무슨 일이 있어.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 8,
      "scene": 2,
      "speaker": "disgust",
      "start": 17.5,
      "end": 20.0,
      "direction": "걱정스레",
      "text": "우리 애가 또 저런 적이 없었는데. 어떻게 해야지?",
      "example": false,
      "editableNote": false
    },
    {
      "id": 9,
      "scene": 2,
      "speaker": "sadness",
      "start": 20.0,
      "end": 24.2,
      "direction": "나직이",
      "text": "무슨 일인지 알아봐야지. 일단 도움이 필요하니까 남편한테 신호 보내.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 10,
      "scene": 2,
      "speaker": "sfx",
      "start": 25.0,
      "end": 31.0,
      "direction": "아빠가 보고 있는 하키 중계 소리",
      "text": "슈웃! 골대 앞으로!",
      "example": true,
      "editableNote": true
    },
    {
      "id": 11,
      "scene": 3,
      "speaker": "anger",
      "start": 33.8,
      "end": 36.5,
      "direction": "화들짝",
      "text": "에, 뭐라고 한 거야?",
      "example": false,
      "editableNote": false
    },
    {
      "id": 12,
      "scene": 3,
      "speaker": "fear",
      "start": 36.5,
      "end": 39.8,
      "direction": "허둥지둥",
      "text": "네? 아, 이런. 죄송합니다. 아무도 안 들었습니다.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 13,
      "scene": 3,
      "speaker": "anger",
      "start": 40.0,
      "end": 44.5,
      "direction": "",
      "text": "쓰레기 버리는 날인가? 혹시 변기 뚜껑 올려놨나? 뭐야, 뭐야!",
      "example": false,
      "editableNote": true
    },
    {
      "id": 14,
      "scene": 3,
      "speaker": "disgust",
      "start": 44.8,
      "end": 46.8,
      "direction": "한심한 듯",
      "text": "또 저 멍청한 표정이다.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 15,
      "scene": 3,
      "speaker": "anger",
      "start": 46.8,
      "end": 48.8,
      "direction": "씩씩거리며",
      "text": "진짜 주먹이 운다, 울어!",
      "example": false,
      "editableNote": false
    },
    {
      "id": 16,
      "scene": 3,
      "speaker": "sadness",
      "start": 49.0,
      "end": 51.8,
      "direction": "한숨 쉬며",
      "text": "다시 신호 보내.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 17,
      "scene": 4,
      "speaker": "dad",
      "start": 52.0,
      "end": 55.5,
      "direction": "영문을 모른 채",
      "text": "아, 그래! 라일리, 학교는 어땠니?",
      "example": false,
      "editableNote": false
    },
    {
      "id": 18,
      "scene": 4,
      "speaker": "disgust",
      "start": 55.8,
      "end": 57.5,
      "direction": "어이없어서",
      "text": "장난해? 세상에…",
      "example": false,
      "editableNote": false
    },
    {
      "id": 19,
      "scene": 4,
      "speaker": "anger",
      "start": 57.5,
      "end": 60.5,
      "direction": "허탈해서",
      "text": "다 이러려고 우리가 그 브라질 조종사를 포기한 거야?",
      "example": false,
      "editableNote": false
    },
    {
      "id": 20,
      "scene": 4,
      "speaker": "anger",
      "start": 60.8,
      "end": 63.0,
      "direction": "큰소리로",
      "text": "비켜! 내가 기쁨이 해 볼까.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 21,
      "scene": 4,
      "speaker": "riley",
      "start": 63.0,
      "end": 65.0,
      "direction": "비꼬듯",
      "text": "학교는 좋았어요. 됐죠?",
      "example": false,
      "editableNote": false
    },
    {
      "id": 22,
      "scene": 4,
      "speaker": "mom",
      "start": 65.0,
      "end": 67.0,
      "direction": "걱정스레",
      "text": "라일리, 너 정말 괜찮니?",
      "example": false,
      "editableNote": false
    },
    {
      "id": 23,
      "scene": 4,
      "speaker": "fear",
      "start": 67.3,
      "end": 69.8,
      "direction": "놀라서",
      "text": "아! 완전 반항의 눈빛입니다!",
      "example": false,
      "editableNote": false
    },
    {
      "id": 24,
      "scene": 4,
      "speaker": "anger",
      "start": 70.0,
      "end": 74.5,
      "direction": "단호하게",
      "text": "대체 왜 저래? 좋아, 실력 행사에 들어간다. 나도 엄하게 나가긴 싫지만…",
      "example": false,
      "editableNote": false
    },
    {
      "id": 25,
      "scene": 4,
      "speaker": "fear",
      "start": 74.8,
      "end": 76.8,
      "direction": "다급하게",
      "text": "안 됩니다! 그건 안 됩니다!",
      "example": false,
      "editableNote": false
    },
    {
      "id": 26,
      "scene": 4,
      "speaker": "dad",
      "start": 76.8,
      "end": 79.0,
      "direction": "엄하게",
      "text": "이런 태도는 마음에 안 드는데.",
      "example": false,
      "editableNote": false
    },
    {
      "id": 27,
      "scene": 4,
      "speaker": "anger",
      "start": 79.0,
      "end": 80.5,
      "direction": "발끈하며",
      "text": "뭐? 어쩌라고!",
      "example": false,
      "editableNote": false
    },
    {
      "id": 28,
      "scene": 4,
      "speaker": "fear",
      "start": 80.5,
      "end": 82.8,
      "direction": "말리며",
      "text": "안 돼! 화나면 안 돼! 계속 행복하세요!",
      "example": false,
      "editableNote": false
    },
    {
      "id": 29,
      "scene": 4,
      "speaker": "riley",
      "start": 82.8,
      "end": 85.0,
      "direction": "",
      "text": "자꾸 왜 이러세요? 좀 내버려 두세요!",
      "example": false,
      "editableNote": true
    },
    {
      "id": 30,
      "scene": 4,
      "speaker": "fear",
      "start": 85.0,
      "end": 87.0,
      "direction": "다급하게",
      "text": "거침없이 건방진 태도를 보입니다!",
      "example": false,
      "editableNote": false
    },
    {
      "id": 31,
      "scene": 4,
      "speaker": "sfx",
      "start": 83.0,
      "end": 87.0,
      "direction": "의자를 밀며 소리치는 분위기",
      "text": "드르륵! 쿵!",
      "example": true,
      "editableNote": true
    }
  ]
};
