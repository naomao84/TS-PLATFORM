use std::net::TcpStream;
use std::io::{Read, Write};

fn main() {
    println!("Testing HTTP parse");
    let body = "HTTP/1.1 200 OK\r\n\r\n{\"data\":[{\"id\":\"gemma-4-26b\"}]}";
    let parts: Vec<&str> = body.splitn(2, "\r\n\r\n").collect();
    let clean_body = if parts.len() == 2 { parts[1] } else { "" };
    println!("body: {}", clean_body);
}
