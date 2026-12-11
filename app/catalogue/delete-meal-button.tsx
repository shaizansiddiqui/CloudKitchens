"use client";

type DeleteMealAction = (formData: FormData) => void | Promise<void>;

export function DeleteMealButton({ action, mealName }: {
  action: DeleteMealAction;
  mealName: string;
}) {
  return (
    <form action={action} onSubmit={event => {
      if (!window.confirm(`Delete ${mealName}? This cannot be undone.`)) event.preventDefault();
    }}>
      <button className="secondary-button" type="submit">Delete meal</button>
    </form>
  );
}
