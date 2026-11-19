/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useState } from 'react';
import {
  EuiContextMenuItem,
  EuiContextMenuPanel,
  EuiHorizontalRule,
  EuiSplitButton,
} from '@elastic/eui';

export interface SplitActionMenuItem {
  id: string;
  label: string;
  icon: string;
  onClick: () => void;
  disabled?: boolean;
  toolTipContent?: string;
  /** A line above the item: it starts another group, for example the AI actions. */
  hasSeparator?: boolean;
  'data-test-subj'?: string;
}

interface SplitActionButtonProps {
  label: string;
  iconType: string;
  onClick: () => void;
  /** The accessible name of the menu button. */
  menuLabel: string;
  items: SplitActionMenuItem[];
  fill?: boolean;
  size?: 's' | 'm';
  /** Turns off the main action and the menu. */
  isDisabled?: boolean;
  /** Turns off only the main action. The menu stays available. */
  isMainDisabled?: boolean;
  'data-test-subj'?: string;
}

/** One main action, and the other ways to do it in the menu of the arrow button. */
export const SplitActionButton = ({
  label,
  iconType,
  onClick,
  menuLabel,
  items,
  fill = false,
  size = 'm',
  isDisabled = false,
  isMainDisabled = false,
  'data-test-subj': dataTestSubj,
}: SplitActionButtonProps) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const menuItems = items.flatMap((item) => {
    const menuItem = (
      <EuiContextMenuItem
        key={item.id}
        icon={item.icon}
        disabled={item.disabled}
        toolTipContent={item.toolTipContent}
        onClick={() => {
          setIsMenuOpen(false);
          item.onClick();
        }}
        data-test-subj={item['data-test-subj']}
      >
        {item.label}
      </EuiContextMenuItem>
    );
    return item.hasSeparator
      ? [<EuiHorizontalRule key={`${item.id}-separator`} margin="none" />, menuItem]
      : [menuItem];
  });

  return (
    <EuiSplitButton fill={fill} size={size} isDisabled={isDisabled}>
      <EuiSplitButton.ActionPrimary
        iconType={iconType}
        onClick={onClick}
        isDisabled={isDisabled || isMainDisabled}
        data-test-subj={dataTestSubj}
      >
        {label}
      </EuiSplitButton.ActionPrimary>
      <EuiSplitButton.ActionSecondary
        iconType="chevronSingleDown"
        aria-label={menuLabel}
        onClick={() => setIsMenuOpen((open) => !open)}
        data-test-subj={dataTestSubj ? `${dataTestSubj}Menu` : undefined}
        popoverProps={{
          isOpen: isMenuOpen,
          closePopover: () => setIsMenuOpen(false),
          panelPaddingSize: 'none',
          anchorPosition: 'downRight',
          children: <EuiContextMenuPanel items={menuItems} />,
        }}
      />
    </EuiSplitButton>
  );
};
