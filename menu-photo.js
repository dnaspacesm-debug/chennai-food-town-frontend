// The server takes this many foods from one photo (menu_photo_service.py). The others are typed.
window.FOODS_PER_PHOTO = 60;

// What to tell when the menu has more foods than that. The last food shows where to go on.
window.describeMissedFoods = ({ foods, found }) =>
  foods && found > foods.length
    ? `This menu has ${found} foods. We added the first ${foods.length}. The last one is "${foods.at(-1)}". Please type the other ${found - foods.length}.`
    : "";

/* Makes a photo of a menu smaller before it is uploaded: phones take photos of 5 MB and more,
   and the server takes 4 MB. Used by the staff website and by the enquiry form,
   and for photos of signed agreements in the Shop History. */
window.shrinkMenuPhoto = async (file, { maxSide = 1600, quality = 0.85 } = {}) => {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = Math.min(1, maxSide / Math.max(image.naturalWidth, image.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
    const pen = canvas.getContext("2d");
    pen.fillStyle = "#ffffff"; // A picture with see-through parts would get a black background.
    pen.fillRect(0, 0, canvas.width, canvas.height);
    pen.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", quality);
  } catch {
    throw new Error("This photo cannot be opened. Please choose another one.");
  } finally {
    URL.revokeObjectURL(url);
  }
};
