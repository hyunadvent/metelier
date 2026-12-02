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
  /** 성격으로 어떤 화가인지 말하는 한 줄 ("... 당신은 ... 화가"). 그림을 어떻게 그렸는지는 말하지 않는다. */
  description: string;
  /** 누가 있나? */
  who: string;
}

export const PAINTER_TYPES: Record<PainterCode, PainterType> = {
  ISFJ: {
    code: 'ISFJ',
    name: '18세기 고요한 정물화가',
    description: '곁에 있는 것들을 소중히 여기고, 티 내지 않고 묵묵히 사람들을 챙기는 당신은 다정하고 따뜻한 화가',
    who: '장 바티스트 시메옹 샤르댕 (프랑스)',
  },
  ISTJ: {
    code: 'ISTJ',
    name: '17세기 네덜란드 황금시대 화가',
    description: '한 번 한 약속은 끝까지 지키고, 맡은 일을 차근차근 성실하게 해내는 당신은 믿음직한 화가',
    who: '요하네스 페르메이르 (네덜란드)',
  },
  INFJ: {
    code: 'INFJ',
    name: '19세기 낭만주의 화가',
    description: '주변에 늘 감사하고, 깊은 생각과 마음을 조용히 품고 있는 당신은 속 깊고 안정적인 화가',
    who: '카스파르 다비트 프리드리히 (독일)',
  },
  INTJ: {
    code: 'INTJ',
    name: '20세기 신조형주의 화가',
    description: '멀리 내다보며 계획을 세우고, 군더더기 없이 꼭 필요한 것만 고르는 당신은 냉철한 전략가 화가',
    who: '피트 몬드리안 (네덜란드)',
  },
  ISTP: {
    code: 'ISTP',
    name: '16세기 북유럽 르네상스 화가',
    description: '말보다 손이 먼저 움직이고, 직접 해 보며 원리를 알아내는 당신은 침착하고 솜씨 좋은 장인 화가',
    who: '알브레히트 뒤러 (독일)',
  },
  ISFP: {
    code: 'ISFP',
    name: '19세기 후기인상주의 화가',
    description: '느낀 마음을 숨기지 않고, 아름다운 것 앞에서 깊이 빠져드는 당신은 감정에 솔직한 자유로운 영혼의 화가',
    who: '빈센트 반 고흐 (네덜란드)',
  },
  INFP: {
    code: 'INFP',
    name: '20세기 몽환적 색채의 화가',
    description: '마음속에 나만의 세계를 품고, 상상과 꿈을 사랑하는 당신은 순수한 이상주의 화가',
    who: '마르크 샤갈 (러시아·프랑스)',
  },
  INTP: {
    code: 'INTP',
    name: '15세기 르네상스 화가',
    description: '끝없이 "왜?" 를 묻고, 궁금한 것은 끝까지 파고드는 당신은 호기심 많은 탐구가 화가',
    who: '레오나르도 다빈치 (이탈리아)',
  },
  ESTP: {
    code: 'ESTP',
    name: '20세기 액션 페인팅 화가',
    description: '생각보다 몸이 먼저 움직이고, 지금 이 순간을 마음껏 즐기는 당신은 거침없고 대담한 화가',
    who: '잭슨 폴록 (미국)',
  },
  ESFP: {
    code: 'ESFP',
    name: '20세기 팝아트 화가',
    description: '어디서나 분위기를 띄우고, 즐거움을 사람들과 나누는 당신은 밝고 유쾌한 무대 위의 화가',
    who: '앤디 워홀 (미국)',
  },
  ENFP: {
    code: 'ENFP',
    name: '20세기 야수파 화가',
    description: '아이디어가 샘솟고, 만나는 사람마다 열정을 옮겨 주는 당신은 생기 넘치는 화가',
    who: '앙리 마티스 (프랑스)',
  },
  ENTP: {
    code: 'ENTP',
    name: '20세기 입체주의 화가',
    description: '당연한 것을 뒤집어 보고, 새로운 방법을 끝없이 시험하는 당신은 재치 있는 발명가 화가',
    who: '파블로 피카소 (스페인)',
  },
  ESTJ: {
    code: 'ESTJ',
    name: '18세기 신고전주의 화가',
    description: '원칙을 분명히 세우고, 일을 확실하게 이끌어 가는 당신은 듬직하고 든든한 화가',
    who: '자크루이 다비드 (프랑스)',
  },
  ESFJ: {
    code: 'ESFJ',
    name: '16세기 풍속화가',
    description: '모두가 함께 어울리는 자리를 만들고, 한 사람 한 사람을 살뜰히 챙기는 당신은 정 많고 따뜻한 화가',
    who: '피터르 브뤼헐 (플랑드르, 지금의 벨기에)',
  },
  ENFJ: {
    code: 'ENFJ',
    name: '19세기 인상주의 화가',
    description: '주변 사람의 마음을 밝히고, 모두가 함께 나아가게 북돋는 당신은 다정한 리더 화가',
    who: '피에르오귀스트 르누아르 (프랑스)',
  },
  ENTJ: {
    code: 'ENTJ',
    name: '17세기 바로크 화가',
    description: '목표를 정하면 망설이지 않고, 사람과 일을 이끌어 끝내 해내는 당신은 타고난 통솔자 화가',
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
