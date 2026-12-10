import Image from "next/image";
import { formatMoney } from "@/lib/format/money";
import type { DisplayAnnouncement } from "./model";
import styles from "./announcement.module.css";

export function AnnouncementCard({
  ad,
  currency,
  title,
  action,
  dismiss,
}: {
  ad: DisplayAnnouncement;
  currency: string;
  title: React.ReactNode;
  action: React.ReactNode;
  dismiss: React.ReactNode;
}) {
  return (
    <div className={styles.frame}>
      <div className={styles.card}>
        {ad.image && (
          <div className={styles.image}>
            <Image src={ad.image} alt="" fill unoptimized sizes="(max-width: 600px) 90vw, 350px" />
          </div>
        )}
        <div className={styles.content}>
          {ad.price !== null && <p className={styles.eyebrow}>Oferta especial</p>}
          {title}
          {ad.body && <p className={styles.body}>{ad.body}</p>}
          {ad.price !== null && (
            <div className={styles.prices}>
              {ad.compareAt != null && ad.compareAt > ad.price && <s>{formatMoney(ad.compareAt, currency)}</s>}
              <strong>{formatMoney(ad.price, currency)}</strong>
            </div>
          )}
          {action}
          {dismiss}
        </div>
      </div>
    </div>
  );
}
