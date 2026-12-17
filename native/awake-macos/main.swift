import Darwin

// Orca owns the write end. EOF also releases the trigger after a crash.
var byte: UInt8 = 0
while true {
    let count = read(STDIN_FILENO, &byte, 1)
    if count == 0 { break }
    if count < 0 && errno != EINTR { exit(1) }
}
