-- Uploaded profile pictures. Users without a row get a generated Blobatar.
CREATE TABLE IF NOT EXISTS profile_photos (
  user_id INT UNSIGNED PRIMARY KEY,
  filename CHAR(41) NOT NULL UNIQUE,
  updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_profile_photos_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
