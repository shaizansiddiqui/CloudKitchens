import { pickupDate } from "../catalogue/data";
import { ratingFields, type Review } from "./data";

export function ReviewFeedback({ review }: { review: Review }) {
  return (
    <>
      <p>{pickupDate.format(new Date(review.created_at))} IST</p>
      <dl className="offer-details">
        {ratingFields.map(({ key, label }) => (
          <div key={key}><dt>{label}</dt><dd>{review[key]} / 5</dd></div>
        ))}
      </dl>
      {review.comment && <p>{review.comment}</p>}
    </>
  );
}
