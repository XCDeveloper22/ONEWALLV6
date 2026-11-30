export type MessageGroupPosition = 'single' | 'first' | 'middle' | 'last';

export interface MessageGroupMeta {
  position: MessageGroupPosition;
  isFirstInGroup: boolean;
  isMiddleInGroup: boolean;
  isLastInGroup: boolean;
  isStandalone: boolean;
  sameAsPrev: boolean;
  sameAsNext: boolean;
}

export function getMessageGroupMeta(options: {
  prevSenderId: string | null | undefined;
  currentSenderId: string;
  nextSenderId: string | null | undefined;
  breakBefore?: boolean;
  breakAfter?: boolean;
}): MessageGroupMeta {
  const {
    prevSenderId,
    currentSenderId,
    nextSenderId,
    breakBefore = false,
    breakAfter = false,
  } = options;

  const sameAsPrev =
    !breakBefore &&
    Boolean(prevSenderId) &&
    Boolean(currentSenderId) &&
    prevSenderId === currentSenderId;

  const sameAsNext =
    !breakAfter &&
    Boolean(nextSenderId) &&
    Boolean(currentSenderId) &&
    nextSenderId === currentSenderId;

  let position: MessageGroupPosition;
  if (sameAsPrev && sameAsNext) {
    position = 'middle';
  } else if (!sameAsPrev && sameAsNext) {
    position = 'first';
  } else if (sameAsPrev && !sameAsNext) {
    position = 'last';
  } else {
    position = 'single';
  }

  return {
    position,
    isFirstInGroup: position === 'first',
    isMiddleInGroup: position === 'middle',
    isLastInGroup: position === 'last',
    isStandalone: position === 'single',
    sameAsPrev,
    sameAsNext,
  };
}

export function getMessengerBubbleRadiusClass(
  position: MessageGroupPosition,
  isOwn: boolean,
): string {
  if (position === 'single') {
    return 'rounded-[20px]';
  }

  if (isOwn) {
    switch (position) {
      case 'first':
        return 'rounded-tl-[20px] rounded-tr-[20px] rounded-bl-[20px] rounded-br-[4px]';
      case 'middle':
        return 'rounded-tl-[20px] rounded-bl-[20px] rounded-tr-[4px] rounded-br-[4px]';
      case 'last':
        return 'rounded-tl-[20px] rounded-bl-[20px] rounded-br-[20px] rounded-tr-[4px]';
    }
  }

  switch (position) {
    case 'first':
      return 'rounded-tl-[20px] rounded-tr-[20px] rounded-br-[20px] rounded-bl-[4px]';
    case 'middle':
      return 'rounded-tr-[20px] rounded-br-[20px] rounded-tl-[4px] rounded-bl-[4px]';
    case 'last':
      return 'rounded-tr-[20px] rounded-br-[20px] rounded-bl-[20px] rounded-tl-[4px]';
  }
}
