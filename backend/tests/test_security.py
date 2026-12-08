from app.core.security import hash_password, verify_password


def test_hash_password():
    password = "securepassword123"

    hashed = hash_password(password)

    assert hashed != password
    assert hashed.startswith("$argon2id$")


def test_verify_correct_password():
    password = "securepassword123"
    hashed = hash_password(password)

    assert verify_password(password, hashed) is True


def test_verify_incorrect_password():
    hashed = hash_password("securepassword123")

    assert verify_password("wrongpassword", hashed) is False


def test_hash_uses_random_salt():
    password = "securepassword123"

    first_hash = hash_password(password)
    second_hash = hash_password(password)

    assert first_hash != second_hash