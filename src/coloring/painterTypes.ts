/**
 * "나는 어떤 화가?" 의 16가지 화가 유형 (docs/PAINTER_TYPES.md).
 * 네 글자는 MBTI 처럼 읽는다: E 활발 / I 차분, S 정교 / N 자유, T 효율 / F 감성, J 계획 / P 즉흥.
 */
export type PainterCode =
  | 'ISFJ' | 'ISTJ' | 'INFJ' | 'INTJ'
  | 'ISTP' | 'ISFP' | 'INFP' | 'INTP'
  | 'ESTP' | 'ESFP' | 'ENFP' | 'ENTP'
  | 'ESTJ' | 'ESFJ' | 'ENFJ' | 'ENTJ';

export interface PainterType {
  code: PainterCode;
  /** 예: "19세기 낭만주의 화가" */
  name: string;
  /** "당신은 ... 화가" 로 끝나는 한 줄 설명 */
  description: string;
  /** 누가 있나? */
  who: string;
}

export const PAINTER_TYPES: Record<PainterCode, PainterType> = {
  ISFJ: {
    code: 'ISFJ',
    name: '18세기 고요한 정물화가',
    description: '부엌의 그릇과 과일처럼 소박한 일상을 정성껏 그린 당신은, 곁에 있는 것들을 소중히 여기고 묵묵히 사람들을 챙기는 다정한 화가',
    who: '장 바티스트 시메옹 샤르댕 (프랑스)',
  },
  ISTJ: {
    code: 'ISTJ',
    name: '17세기 네덜란드 황금시대 화가',
    description: '창으로 드는 빛 한 줄기까지 정확하게 담아낸 당신은, 약속을 지키고 한 땀 한 땀 성실하게 완성하는 믿음직한 화가',
    who: '요하네스 페르메이르 (네덜란드)',
  },
  INFJ: {
    code: 'INFJ',
    name: '19세기 낭만주의 화가',
    description: '자연의 숭고함과 내면의 정서를 그린 당신은, 주변에 감사함을 느끼고 깊은 생각을 조용히 품은 안정적인 화가',
    who: '카스파르 다비트 프리드리히 (독일)',
  },
  INTJ: {
    code: 'INTJ',
    name: '20세기 신조형주의 화가',
    description: '수직과 수평, 세 가지 원색만으로 세상의 질서를 설계한 당신은, 멀리 내다보고 군더더기 없이 계획을 세우는 전략가 화가',
    who: '피트 몬드리안 (네덜란드)',
  },
  ISTP: {
    code: 'ISTP',
    name: '16세기 북유럽 르네상스 화가',
    description: '판화의 가는 선 하나까지 직접 새겨 완성한 당신은, 손으로 직접 만들며 원리를 알아내는 침착한 장인 화가',
    who: '알브레히트 뒤러 (독일)',
  },
  ISFP: {
    code: 'ISFP',
    name: '19세기 후기인상주의 화가',
    description: '별이 소용돌이치는 밤하늘을 마음이 느낀 색 그대로 칠한 당신은, 감정에 솔직하고 아름다움에 깊이 빠져드는 자유로운 영혼의 화가',
    who: '빈센트 반 고흐 (네덜란드)',
  },
  INFP: {
    code: 'INFP',
    name: '20세기 몽환적 색채의 화가',
    description: '하늘을 나는 연인과 꿈속 마을을 그린 당신은, 상상과 동화를 사랑하고 마음속에 자기만의 세계를 가진 이상주의 화가',
    who: '마르크 샤갈 (러시아·프랑스)',
  },
  INTP: {
    code: 'INTP',
    name: '15세기 르네상스 화가',
    description: '그림 옆에 날개와 기계와 해부도를 빼곡히 적어 넣은 당신은, 끝없이 "왜?" 를 묻고 생각을 파고드는 탐구가 화가',
    who: '레오나르도 다빈치 (이탈리아)',
  },
  ESTP: {
    code: 'ESTP',
    name: '20세기 액션 페인팅 화가',
    description: '캔버스를 바닥에 깔고 물감을 뿌리고 흩날린 당신은, 생각보다 몸이 먼저 움직이고 지금 이 순간을 즐기는 대담한 화가',
    who: '잭슨 폴록 (미국)',
  },
  ESFP: {
    code: 'ESFP',
    name: '20세기 팝아트 화가',
    description: '수프 깡통과 스타의 얼굴을 알록달록 찍어 낸 당신은, 어디서나 분위기를 띄우고 즐거움을 나누는 무대 위의 화가',
    who: '앤디 워홀 (미국)',
  },
  ENFP: {
    code: 'ENFP',
    name: '20세기 야수파 화가',
    description: '하늘을 분홍으로, 얼굴을 초록으로 칠하며 색을 해방시킨 당신은, 아이디어가 넘치고 사람들에게 열정을 옮기는 화가',
    who: '앙리 마티스 (프랑스)',
  },
  ENTP: {
    code: 'ENTP',
    name: '20세기 입체주의 화가',
    description: '한 얼굴을 여러 방향에서 본 모습으로 쪼개 다시 맞춘 당신은, 당연한 것을 뒤집고 새로운 방법을 끝없이 시험하는 발명가 화가',
    who: '파블로 피카소 (스페인)',
  },
  ESTJ: {
    code: 'ESTJ',
    name: '18세기 신고전주의 화가',
    description: '반듯한 구도와 또렷한 윤곽으로 역사의 장면을 그린 당신은, 원칙을 세우고 일을 확실하게 이끌어 가는 든든한 화가',
    who: '자크루이 다비드 (프랑스)',
  },
  ESFJ: {
    code: 'ESFJ',
    name: '16세기 풍속화가',
    description: '마을 잔치와 아이들 놀이를 사람들로 가득 채워 그린 당신은, 모두가 함께 어울리는 자리를 만들고 챙기는 따뜻한 화가',
    who: '피터르 브뤼헐 (플랑드르, 지금의 벨기에)',
  },
  ENFJ: {
    code: 'ENFJ',
    name: '19세기 인상주의 화가',
    description: '햇살 아래 춤추고 웃는 사람들의 행복을 그린 당신은, 주변 사람의 마음을 밝히고 함께 나아가게 하는 다정한 리더 화가',
    who: '피에르오귀스트 르누아르 (프랑스)',
  },
  ENTJ: {
    code: 'ENTJ',
    name: '17세기 바로크 화가',
    description: '큰 공방을 이끌며 웅장한 대작을 쏟아 내고 외교관으로도 활약한 당신은, 목표를 정하면 사람과 일을 이끌어 해내는 통솔자 화가',
    who: '페테르 파울 루벤스 (플랑드르, 지금의 벨기에)',
  },
};

/** 네 축의 이름 (결과 화면의 막대에 쓴다). 왼쪽 글자가 + 쪽이다. */
export const PAINTER_AXES = [
  { key: 'EI', plus: 'E', minus: 'I', plusLabel: '활발', minusLabel: '차분', hint: '칠하는 빠르기' },
  { key: 'SN', plus: 'S', minus: 'N', plusLabel: '정교', minusLabel: '자유', hint: '선 안에 칠하기와 고치기' },
  { key: 'TF', plus: 'T', minus: 'F', plusLabel: '효율', minusLabel: '감성', hint: '물감을 고르는 방법' },
  { key: 'JP', plus: 'J', minus: 'P', plusLabel: '계획', minusLabel: '즉흥', hint: '색을 칠하는 순서' },
] as const;

export type PainterAxisKey = (typeof PAINTER_AXES)[number]['key'];
