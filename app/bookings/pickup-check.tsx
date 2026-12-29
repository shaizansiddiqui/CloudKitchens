export function PickupCheck() {
  return <label>
    Ask the recipient for the pickup name
    <input name="reason" required maxLength={100} autoComplete="off" placeholder="Enter the name they give you" />
  </label>;
}
