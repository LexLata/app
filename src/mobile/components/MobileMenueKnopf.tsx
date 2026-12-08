// Menüschaltfläche für den Kopf beider mobilen Öffnen-Ansichten.
import { List } from '@phosphor-icons/react';
import { Bedienknopf } from '@/components/bedienbausteine/bedienknopf/bedienknopf.index';
import { useButtonRollen } from '@/hooks/stil/useButtonRollen';
import { useIconGroessen } from '@/hooks/stil/useTextRollen';

export function MobileMenueKnopf({ onClick }: { onClick: () => void }) {
  const buttonRollen = useButtonRollen();
  const iconGroessen = useIconGroessen();
  return (
    <Bedienknopf onClick={onClick} beschriftung="Menü" stil={buttonRollen.iconButton()}>
      <List aria-hidden size={iconGroessen.iconButton} />
    </Bedienknopf>
  );
}
